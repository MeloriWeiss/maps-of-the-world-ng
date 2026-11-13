import { BaseShapeShape } from '../shape';
import { Rectangle, RectangleConstructorData } from './rectangle.interface';
import { ShapesTypes } from '../../consts';
import { SelectionRect } from '../../tools';
import { Bounds, Point } from '../../interfaces';
import {
  editorShapeRenderContext,
  ShapeRenderContext,
} from '../../rendering/shape-render-context';

/** Реализация прямоугольной фигуры с заливкой и границами. */
export class RectangleShape extends BaseShapeShape implements Rectangle {
  type = ShapesTypes.RECTANGLE;

  width: number;
  height: number;
  fillColor: string;
  x: number;
  y: number;

  constructor(rect: RectangleConstructorData) {
    super(
      {
        name: rect.name,
        strokeColor: rect.strokeColor,
        strokeWidth: rect.strokeWidth,
        opacity: rect.opacity,
        shadowColor: rect.shadowColor,
        shadowBlur: rect.shadowBlur,
        shadowOffsetX: rect.shadowOffsetX,
        shadowOffsetY: rect.shadowOffsetY,
      },
      'Прямоугольник',
    );

    this.width = rect.width;
    this.height = rect.height;
    this.fillColor = rect.fillColor;
    this.x = rect.x;
    this.y = rect.y;
  }

  draw(
    ctx: CanvasRenderingContext2D,
    context: ShapeRenderContext = editorShapeRenderContext,
  ) {
    ctx.lineWidth = this.strokeWidth;
    ctx.fillStyle = context.color(this.fillColor);
    ctx.globalAlpha *= this.opacity;
    ctx.shadowColor = context.color(this.shadowColor ?? 'transparent');
    ctx.shadowBlur = this.shadowBlur ?? 0;
    ctx.shadowOffsetX = this.shadowOffsetX ?? 0;
    ctx.shadowOffsetY = this.shadowOffsetY ?? 0;

    if (this.selected) {
      ctx.strokeStyle = context.color('--btn-primary-bg-color');
    } else {
      ctx.strokeStyle = context.color(this.strokeColor);
    }

    ctx.beginPath();
    ctx.fillRect(this.x, this.y, this.width, this.height);
    ctx.strokeRect(this.x, this.y, this.width, this.height);
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 0;
  }

  clickOn(point: Point) {
    const shapeX = this.x;
    const shapeY = this.y;
    const shapeEndX = shapeX + this.width;
    const shapeEndY = shapeY + this.height;

    return (
      point.x > shapeX &&
      point.x < shapeEndX &&
      point.y > shapeY &&
      point.y < shapeEndY
    );
  }

  selectByClick(point: Point) {
    const shapeX = this.x;
    const shapeY = this.y;
    const shapeEndX = shapeX + this.width;
    const shapeEndY = shapeY + this.height;

    if (
      point.x > shapeX &&
      point.x < shapeEndX &&
      point.y > shapeY &&
      point.y < shapeEndY
    ) {
      this.selected = true;
    }

    return this.selected;
  }

  selectByDraw(selectionRect: SelectionRect) {
    const shapeX = this.x;
    const shapeY = this.y;
    const shapeEndX = shapeX + this.width;
    const shapeEndY = shapeY + this.height;

    this.selected =
      shapeX < selectionRect.x + selectionRect.width &&
      shapeEndX > selectionRect.x &&
      shapeY < selectionRect.y + selectionRect.height &&
      shapeEndY > selectionRect.y;

    return this.selected;
  }

  changePosition(point: Point) {
    this.x = this.x + point.x;
    this.y = this.y + point.y;
  }

  getBounds() {
    return {
      x: this.x,
      y: this.y,
      width: this.width,
      height: this.height,
    };
  }

  transform(from: Bounds, to: Bounds) {
    const start = transformPoint(this.x, this.y, from, to);
    const end = transformPoint(
      this.x + this.width,
      this.y + this.height,
      from,
      to,
    );

    this.x = start.x;
    this.y = start.y;
    this.width = end.x - start.x;
    this.height = end.y - start.y;
  }
}

function transformPoint(x: number, y: number, from: Bounds, to: Bounds) {
  return {
    x: to.x + ((x - from.x) / Math.max(from.width, 0.001)) * to.width,
    y: to.y + ((y - from.y) / Math.max(from.height, 0.001)) * to.height,
  };
}
