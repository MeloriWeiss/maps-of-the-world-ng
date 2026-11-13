import { readdir, readFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import ts from 'typescript';
import {
  ASTWithSource,
  BindingPipe,
  Conditional,
  LiteralMap,
  LiteralPrimitive,
  parseTemplate,
} from '@angular/compiler';

const root = process.cwd();
const errors = [];
const dynamic = [];
const dictionaries = new Map();
const files = [];

/** Собирает только исходники web; зависимости и артефакты сборки не анализируются. */
async function collect(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) await collect(path);
    else if (/\.(ts|html)$/.test(entry.name) && !entry.name.endsWith('.spec.ts')) {
      files.push(path);
    }
  }
}

function unwrap(expression) {
  while (
    ts.isAsExpression(expression) ||
    ts.isSatisfiesExpression(expression) ||
    ts.isParenthesizedExpression(expression)
  ) expression = expression.expression;
  return expression;
}

function literal(expression) {
  if (!expression) return undefined;
  const value = unwrap(expression);
  return ts.isStringLiteralLike(value) ? value.text : undefined;
}

function placeholders(message) {
  return new Set([...message.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map((match) => match[1]));
}

function sameKeys(left, right) {
  return left.size === right.size && [...left].every((key) => right.has(key));
}

/** Читает литералы словарей через AST, не исполняя модули приложения. */
function readDictionary(source, path) {
  const messages = new Map();
  for (const statement of source.statements) {
    if (!ts.isVariableStatement(statement)) continue;
    for (const declaration of statement.declarationList.declarations) {
      if (!declaration.initializer) continue;
      const object = unwrap(declaration.initializer);
      if (!ts.isObjectLiteralExpression(object)) continue;
      for (const property of object.properties) {
        if (!ts.isPropertyAssignment(property)) {
          errors.push(`${path}: словарь должен состоять из явных строковых свойств`);
          continue;
        }
        const key = ts.isIdentifier(property.name) ? property.name.text : literal(property.name);
        const message = literal(property.initializer);
        if (key === undefined || message === undefined) {
          errors.push(`${path}: ключи и переводы должны быть строковыми литералами`);
          continue;
        }
        if (messages.has(key)) errors.push(`${path}: повторный ключ ${key}`);
        messages.set(key, message);
      }
    }
  }
  if (!messages.size) errors.push(`${path}: не найден словарь`);
  return messages;
}

/** Проверяет существование статического ключа и параметры, доступные без вычисления кода. */
function checkUsage(key, params, location) {
  const message = dictionaries.get(key);
  if (message === undefined) {
    errors.push(`${location}: неизвестный ключ ${key}`);
    return;
  }
  if (params === null) {
    dynamic.push(`${location}: параметры ${key}`);
    return;
  }
  const expected = placeholders(message);
  for (const name of expected) {
    if (!params.has(name)) errors.push(`${location}: ${key} — отсутствует параметр ${name}`);
  }
  for (const name of params) {
    if (!expected.has(name)) errors.push(`${location}: ${key} — неизвестный параметр ${name}`);
  }
}

function tsParams(expression) {
  if (!expression) return new Set();
  const object = unwrap(expression);
  if (!ts.isObjectLiteralExpression(object)) return null;
  const names = new Set();
  for (const property of object.properties) {
    if (!ts.isPropertyAssignment(property) && !ts.isShorthandPropertyAssignment(property)) return null;
    const name = ts.isIdentifier(property.name) ? property.name.text : literal(property.name);
    if (name === undefined) return null;
    names.add(name);
  }
  return names;
}

function checkTypeScript(source, path) {
  function visit(node) {
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      /translat|i18n/i.test(node.expression.expression.getText(source)) &&
      ['translate', 'selectTranslate', 'translateSignal'].includes(node.expression.name.text)
    ) {
      const key = literal(node.arguments[0]);
      const line = source.getLineAndCharacterOfPosition(node.getStart()).line + 1;
      const location = `${path}:${line}`;
      if (key === undefined) dynamic.push(`${location}: динамический ключ`);
      else checkUsage(key, tsParams(node.arguments[1]), location);
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
}

function templateKeys(expression) {
  if (expression instanceof ASTWithSource) return templateKeys(expression.ast);
  if (expression instanceof LiteralPrimitive && typeof expression.value === 'string') return [expression.value];
  if (expression instanceof Conditional) {
    const yes = templateKeys(expression.trueExp);
    const no = templateKeys(expression.falseExp);
    return yes && no ? [...yes, ...no] : null;
  }
  return null;
}

/** Обходит AST Angular, включая атрибуты, события, интерполяции и control flow. */
function checkTemplate(text, path) {
  const parsed = parseTemplate(text, path);
  for (const error of parsed.errors ?? []) errors.push(`${path}: ${error}`);
  const seen = new WeakSet();
  function visit(node) {
    if (!node || typeof node !== 'object' || seen.has(node)) return;
    seen.add(node);
    if (node instanceof BindingPipe && node.name === 'translate') {
      const keys = templateKeys(node.exp);
      const line = text.slice(0, node.sourceSpan.start).split('\n').length;
      const location = `${path}:${line}`;
      const argument = node.args[0];
      const params = !argument ? new Set()
        : argument instanceof LiteralMap ? new Set(argument.keys.map((key) => key.key))
        : null;
      if (!keys) dynamic.push(`${location}: динамический ключ`);
      else for (const key of keys) if (key) checkUsage(key, params, location);
    }
    for (const [name, value] of Object.entries(node)) {
      if (['sourceSpan', 'span', 'keySpan', 'nameSpan', 'valueSpan', 'startSourceSpan', 'endSourceSpan', 'i18n'].includes(name)) continue;
      if (Array.isArray(value)) value.forEach(visit);
      else visit(value);
    }
  }
  parsed.nodes.forEach(visit);
}

/** Берёт список языков из общей конфигурации, не исполняя её модуль. */
async function readLanguages() {
  const path = join(root, 'libs/shared/shared/src/lib/i18n/consts/languages.ts');
  const source = ts.createSourceFile(path, await readFile(path, 'utf8'), ts.ScriptTarget.Latest, true);
  for (const statement of source.statements) {
    if (!ts.isVariableStatement(statement)) continue;
    for (const declaration of statement.declarationList.declarations) {
      if (declaration.name.getText(source) !== 'APP_LANGUAGES' || !declaration.initializer) continue;
      const array = unwrap(declaration.initializer);
      if (!ts.isArrayLiteralExpression(array)) break;
      const languages = array.elements.map((element) => {
        const object = unwrap(element);
        if (!ts.isObjectLiteralExpression(object)) return undefined;
        const property = object.properties.find((item) =>
          ts.isPropertyAssignment(item) && item.name.getText(source) === 'id');
        return property && ts.isPropertyAssignment(property) ? literal(property.initializer) : undefined;
      });
      if (languages.length && languages.every((language) => language !== undefined)) return languages;
    }
  }
  throw new Error('APP_LANGUAGES должен содержать явный список языков с id');
}

const languages = await readLanguages();
const defaultLanguage = languages[0];
await collect(join(root, 'libs/web'));
await collect(join(root, 'apps/web/src'));
const sources = new Map(await Promise.all(files.map(async (path) => [path, await readFile(path, 'utf8')])));
const pairs = new Map();
for (const [path, text] of sources) {
  const match = /^(.*[\\/])(?:(.+)\.)?([\w-]+)\.ts$/.exec(path);
  if (!match || !path.includes(`${join('lib', 'i18n')}`)) continue;
  if (!languages.includes(match[3])) continue;
  const source = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true);
  const messages = readDictionary(source, relative(root, path));
  const pair = pairs.get(match[1] + (match[2] ?? '')) ?? {};
  pair[match[3]] = messages;
  pairs.set(match[1] + (match[2] ?? ''), pair);
}
for (const [path, pair] of pairs) {
  const fallback = pair[defaultLanguage];
  if (!fallback) {
    errors.push(`${relative(root, path)}: отсутствует основной язык ${defaultLanguage}`);
    continue;
  }
  for (const [key, message] of fallback) dictionaries.set(key, message);
  for (const language of languages) {
    const selected = pair[language];
    if (!selected) {
      errors.push(`${relative(root, path)}: отсутствует язык ${language}`);
      continue;
    }
    if (!sameKeys(new Set(fallback.keys()), new Set(selected.keys()))) {
      errors.push(`${relative(root, path)}: ключи ${defaultLanguage}/${language} не совпадают`);
    }
    for (const [key, message] of fallback) {
      const translation = selected.get(key);
      if (translation !== undefined && !sameKeys(placeholders(message), placeholders(translation))) {
        errors.push(`${relative(root, path)}: параметры ${defaultLanguage}/${language} не совпадают для ${key}`);
      }
    }
  }
}
if (!pairs.size) errors.push('Не найдены словари переводов');
for (const [path, text] of sources) {
  const name = relative(root, path);
  if (path.endsWith('.html')) checkTemplate(text, name);
  else if (!path.includes(`${join('lib', 'i18n')}`)) {
    checkTypeScript(ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true), name);
  }
}
for (const error of errors) console.error(error);
if (dynamic.length) {
  console.warn(`Требуют ручной проверки: ${dynamic.length} динамических ключей/параметров`);
  dynamic.forEach((item) => console.warn(item));
}
console.log(`Словари: ${pairs.size}; ключи: ${dictionaries.size}; ошибки: ${errors.length}`);
process.exitCode = errors.length ? 1 : 0;
