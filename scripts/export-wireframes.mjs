#!/usr/bin/env node
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { dirname, join, parse } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const directory = join(root, 'docs/design/wireframes');
const files = (await readdir(directory)).filter((name) => name.endsWith('.excalidraw')).sort();
if (!files.length) throw new Error(`No .excalidraw files found in ${directory}`);

const esc = (value) => String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const num = (value) => Number(value) || 0;

function renderElement(element, offsetX, offsetY) {
  if (element.isDeleted) return '';
  const x = num(element.x) - offsetX;
  const y = num(element.y) - offsetY;
  const width = num(element.width);
  const height = num(element.height);
  const opacity = Math.max(0, Math.min(100, num(element.opacity ?? 100))) / 100;
  const stroke = element.strokeColor || 'none';
  const fill = element.backgroundColor && element.backgroundColor !== 'transparent' ? element.backgroundColor : 'none';
  const strokeWidth = Math.max(0, num(element.strokeWidth));
  const dash = element.strokeStyle === 'dashed' ? ' stroke-dasharray="6 4"' : element.strokeStyle === 'dotted' ? ' stroke-dasharray="2 4"' : '';
  const transform = element.angle ? ` transform="rotate(${element.angle * 180 / Math.PI} ${x + width / 2} ${y + height / 2})"` : '';
  const common = `stroke="${esc(stroke)}" stroke-width="${strokeWidth}" fill="${esc(fill)}" opacity="${opacity}"${dash}${transform}`;

  if (element.type === 'rectangle') {
    const radius = element.roundness ? 8 : 0;
    return `<rect x="${x}" y="${y}" width="${width}" height="${height}" rx="${radius}" ${common}/>`;
  }
  if (element.type === 'ellipse') return `<ellipse cx="${x + width / 2}" cy="${y + height / 2}" rx="${Math.abs(width / 2)}" ry="${Math.abs(height / 2)}" ${common}/>`;
  if (element.type === 'text') {
    const lines = String(element.text ?? '').split('\n');
    const size = num(element.fontSize) || 16;
    const family = element.fontFamily === 1 ? 'Virgil, cursive' : element.fontFamily === 3 ? 'monospace' : 'Arial, sans-serif';
    const anchor = element.textAlign === 'center' ? 'middle' : element.textAlign === 'right' ? 'end' : 'start';
    const tx = x + (anchor === 'middle' ? width / 2 : anchor === 'end' ? width : 0);
    const spans = lines.map((line, i) => `<tspan x="${tx}" dy="${i ? size * (num(element.lineHeight) || 1.25) : 0}">${esc(line)}</tspan>`).join('');
    return `<text x="${tx}" y="${y + size}" fill="${esc(stroke)}" font-family="${family}" font-size="${size}" text-anchor="${anchor}" opacity="${opacity}"${transform}>${spans}</text>`;
  }
  if (element.type === 'line' || element.type === 'arrow') {
    const points = element.points?.length ? element.points : [[0, 0], [width, height]];
    const coords = points.map(([px, py]) => `${x + num(px)},${y + num(py)}`).join(' ');
    const marker = element.type === 'arrow' && element.endArrowhead ? ' marker-end="url(#arrowhead)"' : '';
    const start = element.type === 'arrow' && element.startArrowhead ? ' marker-start="url(#arrowhead-start)"' : '';
    return `<polyline points="${coords}" fill="none" stroke="${esc(stroke)}" stroke-width="${strokeWidth}" opacity="${opacity}"${dash}${marker}${start}${transform}/>`;
  }
  return '';
}

for (const name of files) {
  const inputPath = join(directory, name);
  const scene = JSON.parse(await readFile(inputPath, 'utf8'));
  const visible = (scene.elements ?? []).filter((element) => !element.isDeleted);
  if (!visible.length) throw new Error(`${name} has no visible elements`);
  const minX = Math.min(...visible.map((e) => num(e.x)));
  const minY = Math.min(...visible.map((e) => num(e.y)));
  const maxX = Math.max(...visible.map((e) => num(e.x) + Math.abs(num(e.width))));
  const maxY = Math.max(...visible.map((e) => num(e.y) + Math.abs(num(e.height))));
  const pad = 16;
  const width = Math.ceil(maxX - minX + pad * 2);
  const height = Math.ceil(maxY - minY + pad * 2);
  const body = visible.map((element) => renderElement(element, minX - pad, minY - pad)).join('\n');
  const svg = `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">\n<defs><marker id="arrowhead" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0,0 L8,4 L0,8 z" fill="context-stroke"/></marker><marker id="arrowhead-start" markerWidth="8" markerHeight="8" refX="1" refY="4" orient="auto"><path d="M8,0 L0,4 L8,8 z" fill="context-stroke"/></marker></defs>\n<rect width="100%" height="100%" fill="${esc(scene.appState?.viewBackgroundColor || '#ffffff')}"/>\n${body}\n</svg>\n`;
  const outputPath = join(directory, `${parse(name).name}.svg`);
  await writeFile(outputPath, svg);
  const pngPath = join(directory, `${parse(name).name}.png`);
  const raster = spawnSync('sips', ['-s', 'format', 'png', outputPath, '--out', pngPath], { encoding: 'utf8' });
  if (raster.status !== 0) {
    console.log(`SVG exported: ${outputPath}; PNG unavailable (${(raster.stderr || raster.stdout || 'sips failed').trim()})`);
  } else {
    console.log(`SVG and PNG exported: ${outputPath}, ${pngPath}`);
  }
}
