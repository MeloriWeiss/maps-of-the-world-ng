import { Line, LineConstructorData } from './line.interface';
import { BaseShapeShape } from '../shape';
import { ShapesTypes } from '../../consts';
import { Bounds, Point } from '../../interfaces';
import { SelectionRect } from '../../tools';
import {
  editorShapeRenderContext,
  ShapeRenderContext,
} from '../../rendering/shape-render-context';

/** Реализация фигуры линии для отображения и редактирования на карте. */
export class LineShape extends BaseShapeShape implements Line {
  type = ShapesTypes.LINE;

  protected override partialErase = true;
  points: Point[] = [];

  #selectThreshold = 4;

  constructor(line: LineConstructorData) {
    super(
      {
        name: line.name,
        strokeColor: line.strokeColor,
        strokeWidth: line.strokeWidth,
        opacity: line.opacity,
        shadowColor: line.shadowColor,
        shadowBlur: line.shadowBlur,
        shadowOffsetX: line.shadowOffsetX,
        shadowOffsetY: line.shadowOffsetY,
      },
      'Линия',
    );

    this.points = line.points;
  }

  draw(
    ctx: CanvasRenderingContext2D,
    context: ShapeRenderContext = editorShapeRenderContext,
  ) {
    ctx.lineWidth = this.strokeWidth;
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
    ctx.moveTo(this.points[0].x, this.points[0].y);

    for (let i = 1; i < this.points.length; i++) {
      ctx.lineTo(this.points[i].x, this.points[i].y);
    }
    ctx.stroke();
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 0;
  }

  clickOn(point: Point) {
    for (let i = 0; i < this.points.length - 1; i++) {
      const p1 = this.points[i];
      const p2 = this.points[i + 1];

      const distance = this.getDistancePointToSegment(
        point.x,
        point.y,
        p1.x,
        p1.y,
        p2.x,
        p2.y,
      );

      if (distance <= this.#selectThreshold) return true;
    }

    return false;
  }

  selectByClick(point: Point) {
    for (let i = 0; i < this.points.length - 1; i++) {
      const p1 = this.points[i];
      const p2 = this.points[i + 1];

      const distance = this.getDistancePointToSegment(
        point.x,
        point.y,
        p1.x,
        p1.y,
        p2.x,
        p2.y,
      );

      if (distance <= this.#selectThreshold) {
        this.selected = true;
        break;
      } else {
        this.selected = false;
      }
    }

    return this.selected;
  }

  selectByDraw(selectionRect: SelectionRect) {
    for (let i = 0; i < this.points.length; i++) {
      const p1 = this.points[i];

      if (lineIntersectsRect(p1.x, p1.y, selectionRect)) {
        this.selected = true;
        break;
      } else {
        this.selected = false;
      }
    }

    function lineIntersectsRect(x1: number, y1: number, rect: SelectionRect) {
      return (
        x1 >= rect.x &&
        x1 <= rect.x + rect.width &&
        y1 >= rect.y &&
        y1 <= rect.y + rect.height
      );
    }

    return this.selected;
  }

  changePosition(point: Point) {
    this.moveErasures(point);
    for (const p of this.points) {
      p.x = p.x + point.x;
      p.y = p.y + point.y;
    }
  }

  getBounds() {
    if (this.points.length === 0) {
      return { x: 0, y: 0, width: 0, height: 0 };
    }

    let minX = this.points[0].x;
    let maxX = this.points[0].x;
    let minY = this.points[0].y;
    let maxY = this.points[0].y;

    for (let i = 1; i < this.points.length; i++) {
      const p = this.points[i];
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }

    return {
      x: minX - this.strokeWidth / 2,
      y: minY - this.strokeWidth / 2,
      width: maxX - minX + this.strokeWidth,
      height: maxY - minY + this.strokeWidth,
    };
  }

  transform(from: Bounds, to: Bounds) {
    this.transformErasures(from, to);
    for (const point of this.points) {
      point.x =
        to.x + ((point.x - from.x) / Math.max(from.width, 0.001)) * to.width;
      point.y =
        to.y + ((point.y - from.y) / Math.max(from.height, 0.001)) * to.height;
    }
  }

  getDistancePointToSegment(
    px: number,
    py: number,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
  ) {
    const lineLengthSquared = (x2 - x1) ** 2 + (y2 - y1) ** 2;

    if (lineLengthSquared === 0) {
      return Math.hypot(px - x1, py - y1);
    }

    let t = ((px - x1) * (x2 - x1) + (py - y1) * (y2 - y1)) / lineLengthSquared;
    t = Math.max(0, Math.min(1, t));

    const closestX = x1 + t * (x2 - x1);
    const closestY = y1 + t * (y2 - y1);

    return Math.hypot(px - closestX, py - closestY);
  }
}
