import { Text, TextConstructorData } from './text.interface';
import { BaseShapeShape } from '../shape';
import { ShapesTypes } from '../../consts';
import { Bounds, Point } from '../../interfaces';
import { WORKSHOP_RENDERING } from '../../consts/workshop-rendering';
import { SelectionRect } from '../../tools';
import {
  editorShapeRenderContext,
  ShapeRenderContext,
} from '../../rendering/shape-render-context';

/** Реализация текстовой фигуры с измерением и отрисовкой текста. */
export class TextShape extends BaseShapeShape implements Text {
  type = ShapesTypes.TEXT;

  text: string;
  x: number;
  y: number;
  fontSize: number;
  fontFamily: string;
  fillColor: string;

  /** Длинная подпись не считается различимой, если высота её шрифта слишком мала. */
  override isVisibleAtZoom(zoom: number, bounds: Bounds = this.getBounds()) {
    return (
      this.fontSize * zoom >= WORKSHOP_RENDERING.minTextPixels &&
      super.isVisibleAtZoom(zoom, bounds)
    );
  }

  constructor(data: TextConstructorData) {
    super(
      {
        name: data.name,
        strokeColor: data.strokeColor,
        strokeWidth: data.strokeWidth,
        opacity: data.opacity,
        shadowColor: data.shadowColor,
        shadowBlur: data.shadowBlur,
        shadowOffsetX: data.shadowOffsetX,
        shadowOffsetY: data.shadowOffsetY,
      },
      'Текст',
    );

    this.text = data.text;
    this.x = data.x;
    this.y = data.y;
    this.fontSize = data.fontSize;
    this.fontFamily = data.fontFamily;
    this.fillColor = data.fillColor;
  }

  draw(
    ctx: CanvasRenderingContext2D,
    context: ShapeRenderContext = editorShapeRenderContext,
  ) {
    ctx.save();
    ctx.font = `${this.fontSize}px ${this.fontFamily}`;
    ctx.globalAlpha *= this.opacity;
    ctx.fillStyle = context.color(this.fillColor);
    ctx.shadowColor = context.color(this.shadowColor ?? 'transparent');
    ctx.shadowBlur = this.shadowBlur ?? 0;
    ctx.shadowOffsetX = this.shadowOffsetX ?? 0;
    ctx.shadowOffsetY = this.shadowOffsetY ?? 0;
    ctx.fillText(this.text, this.x, this.y);
    ctx.restore();
  }

  clickOn(point: Point) {
    const bounds = this.getBounds();
    return (
      point.x >= bounds.x &&
      point.x <= bounds.x + bounds.width &&
      point.y >= bounds.y &&
      point.y <= bounds.y + bounds.height
    );
  }

  selectByClick(point: Point) {
    this.selected = this.clickOn(point);
    return this.selected;
  }

  selectByDraw(selectionRect: SelectionRect) {
    const bounds = this.getBounds();
    this.selected =
      bounds.x < selectionRect.x + selectionRect.width &&
      bounds.x + bounds.width > selectionRect.x &&
      bounds.y < selectionRect.y + selectionRect.height &&
      bounds.y + bounds.height > selectionRect.y;
    return this.selected;
  }

  changePosition(point: Point) {
    this.x += point.x;
    this.y += point.y;
  }

  getBounds(context: ShapeRenderContext = editorShapeRenderContext) {
    const width = context.measureText(
      this.text,
      `${this.fontSize}px ${this.fontFamily}`,
    );
    const height = this.fontSize;

    return {
      x: this.x,
      y: this.y - height,
      width,
      height,
    };
  }

  transform(from: Bounds, to: Bounds) {
    const scaleX = to.width / Math.max(from.width, 0.001);
    const scaleY = to.height / Math.max(from.height, 0.001);
    this.x = to.x + (this.x - from.x) * scaleX;
    this.y = to.y + (this.y - from.y) * scaleY;
    const fontScale =
      Math.abs(scaleY - 1) < 0.001
        ? Math.abs(scaleX)
        : Math.abs(scaleX - 1) < 0.001
          ? Math.abs(scaleY)
          : Math.sqrt(Math.abs(scaleX * scaleY));
    this.fontSize = Math.max(1, this.fontSize * fontScale);
  }
}
