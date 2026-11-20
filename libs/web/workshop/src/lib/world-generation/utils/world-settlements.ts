import type { WorldGenerationConfig } from '@wm/shared/workshop';
import { LineShape, RectangleShape, TextShape } from '../../shapes';
import type { Shape } from '../../shapes';
import type { WorldGeography } from '../interfaces/world-geography';
import { WORLD_DETAIL } from '../consts/world-generation';
import { hashSeed, mulberry32 } from '../../services/utils/seeded-random';

/**
 * Создаёт страны по ближайшему центру на суше, города и кварталы.
 * Seed воспроизводим; фигуры используют существующие пороги видимости.
 * Политическая модель условная, без симуляции населения и истории.
 */
export function generateWorldSettlements(
  config: WorldGenerationConfig,
  geography: WorldGeography,
): { name: string; shapes: Shape[] }[] {
  const countries: Shape[] = [];
  const cities: Shape[] = [];
  const terrain: Shape[] = [];
  const { columns, rows } = geography;
  const cell = config.width / columns;
  const random = mulberry32(hashSeed(config.seed + ':settlements'));
  const land = new Set<number>();
  for (const run of geography.land) {
    for (let x = run.x; x < run.x + run.length; x++) {
      land.add(run.y * columns + x);
    }
  }
  const centers: { x: number; y: number; cells: number[] }[] = [];
  const spacing = WORLD_DETAIL.countrySpacing;
  for (let y = spacing / 2; y < rows; y += spacing) {
    for (let x = spacing / 2; x < columns; x += spacing) {
      const cx = Math.floor(x + (random() - 0.5) * spacing * 0.7);
      const cy = Math.floor(y + (random() - 0.5) * spacing * 0.7);
      if (land.has(cy * columns + cx))
        centers.push({ x: cx, y: cy, cells: [] });
    }
  }
  // При отсутствии центров используем первую ячейку суши.
  if (!centers.length) {
    const first = land.values().next().value;
    if (first === undefined) return [];
    centers.push({
      x: first % columns,
      y: Math.floor(first / columns),
      cells: [],
    });
  }
  const owners = new Map<number, number>();
  for (const key of land) {
    const x = key % columns;
    const y = Math.floor(key / columns);
    let nearest = 0;
    let distance = Infinity;
    centers.forEach((center, index) => {
      const next = (x - center.x) ** 2 + (y - center.y) ** 2;
      if (next < distance) {
        distance = next;
        nearest = index;
      }
    });
    owners.set(key, nearest);
    centers[nearest].cells.push(key);
  }
  const countryZoom = WORLD_DETAIL.countryScreenWidth / config.width;
  const cityZoom = WORLD_DETAIL.cityScreenWidth / config.width;
  const terrainZoom = WORLD_DETAIL.terrainScreenWidth / config.width;
  const add = (
    target: Shape[],
    shape: Shape,
    minZoom: number,
    maxZoom = Infinity,
  ) => {
    shape.minZoom = minZoom;
    shape.maxZoom = maxZoom;
    target.push(shape);
  };
  const label = (text: string, x: number, y: number, size: number) =>
    new TextShape({
      name: text,
      text,
      x,
      y,
      fontSize: size,
      fontFamily: 'serif',
      fillColor: '--world-settlement-color',
      strokeColor: '--world-settlement-color',
      strokeWidth: 0,
      opacity: 1,
    });
  const line = (
    name: string,
    points: { x: number; y: number }[],
    width: number,
    color: string,
  ) =>
    new LineShape({
      name,
      points,
      strokeWidth: width,
      strokeColor: color,
      opacity: 1,
    });
  for (const [key, owner] of owners) {
    const x = key % columns;
    const y = Math.floor(key / columns);
    for (const [neighbor, vertical] of [
      [x + 1 < columns ? key + 1 : -1, true],
      [key + columns, false],
    ] as const) {
      const other = owners.get(neighbor);
      if (other === undefined || other === owner) continue;
      const points = vertical
        ? [
            { x: (x + 1) * cell, y: y * cell },
            { x: (x + 1) * cell, y: (y + 1) * cell },
          ]
        : [
            { x: x * cell, y: (y + 1) * cell },
            { x: (x + 1) * cell, y: (y + 1) * cell },
          ];
      add(
        countries,
        line(
          'Государственная граница',
          points,
          cell * 0.025,
          '--world-border-color',
        ),
        countryZoom,
      );
    }
  }
  centers.forEach((center, country) => {
    add(
      countries,
      label(
        `Страна ${country + 1}`,
        center.x * cell,
        center.y * cell,
        cell * 0.65,
      ),
      countryZoom,
      cityZoom,
    );
    const available = [...center.cells];
    for (
      let city = 0;
      city < WORLD_DETAIL.citiesPerCountry && available.length;
      city++
    ) {
      const index = Math.floor(random() * available.length);
      const key = available.splice(index, 1)[0];
      const x = ((key % columns) + 0.5) * cell;
      const y = (Math.floor(key / columns) + 0.5) * cell;
      const name =
        city === 0 ? `Столица ${country + 1}` : `Город ${country + 1}.${city}`;
      const size = cell * 0.12;
      add(
        cities,
        new RectangleShape({
          name,
          x: x - size / 2,
          y: y - size / 2,
          width: size,
          height: size,
          fillColor: '--world-settlement-color',
          strokeColor: '--world-settlement-color',
          strokeWidth: 0,
          opacity: 1,
        }),
        cityZoom,
        terrainZoom,
      );
      add(cities, label(name, x + size, y, cell * 0.22), cityZoom, terrainZoom);
      add(
        terrain,
        line(
          `Улица · ${name}`,
          [
            { x: x - cell * 0.22, y },
            { x: x + cell * 0.22, y },
          ],
          cell * 0.025,
          '--world-road-color',
        ),
        terrainZoom,
      );
      for (
        let building = 0;
        building < WORLD_DETAIL.buildingsPerCity;
        building++
      ) {
        const bx = x + ((building % 6) - 2.5) * cell * 0.07;
        const by = y + (building < 6 ? -1 : 1) * cell * 0.07;
        add(
          terrain,
          new RectangleShape({
            name: `Дом · ${name}`,
            x: bx,
            y: by,
            width: cell * 0.04,
            height: cell * (0.035 + random() * 0.025),
            fillColor: '--world-settlement-color',
            strokeColor: '--world-border-color',
            strokeWidth: cell * 0.004,
            opacity: 1,
          }),
          terrainZoom,
        );
      }
    }
  });
  return [
    { name: 'Страны', shapes: countries },
    { name: 'Города', shapes: cities },
    { name: 'Местность', shapes: terrain },
  ];
}
