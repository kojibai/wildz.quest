import { unsupported } from './creation-language';

const number = '(\\d+(?:\\.\\d+)?|\\.\\d+)';
const unit = '(?:\\s*(?:m|meters?|metres?))?';
export type Dimensions = { width?: number; height?: number; depth?: number; thickness?: number };
// Compile the fixed measurement grammar once per planner worker.
const axisPatterns = ([['width', 'wide|width'], ['height', 'tall|high|height'], ['depth', 'deep|long|depth|length'], ['thickness', 'thick|thickness']] as const).map(([axis,aliases])=>({
  axis,
  after: new RegExp(`(?<![\\w.\\-])${number}${unit}\\s*(?:${aliases})\\b`),
  before: new RegExp(`\\b(?:${aliases})\\s*(?:of|=|:|to)?\\s*${number}${unit}\\b`)
}));
const dimensionsPattern = new RegExp(`(?<![\\w.\\-])${number}${unit}\\s*(?:[x×]|by)\\s*${number}${unit}(?:\\s*(?:[x×]|by)\\s*${number}${unit})?\\b`);
export function dimensions(text: string): Dimensions {
  if(!/\d/.test(text)) return {};
  const result: Dimensions = {};
  for (const {axis,after,before} of axisPatterns) {
    const value = after.exec(text)?.[1] ?? before.exec(text)?.[1];
    if (value !== undefined) result[axis] = Number(value);
  }
  // Unlabelled dimensions use the documented width x depth x height order.
  const triple = dimensionsPattern.exec(text);
  if (triple) { result.width ??= Number(triple[1]); result.depth ??= Number(triple[2]); if (triple[3]) result.height ??= Number(triple[3]); }
  if (Object.values(result).some(n => !Number.isFinite(n) || n! <= 0 || n! > 256)) unsupported('Use positive dimensions up to 256 meters; larger projects need explicit connected graph parts.');
  if (/\b(?:\d+(?:\.\d+)?)\s*(feet|foot|ft|inches|inch|cm|centimeters?|centimetres?)\b/.test(text)) unsupported('Local dimension requests currently use meters. Convert the dimensions to meters or provide an explicit creation graph.');
  if (/\b(?:width|height|depth|length|thickness)\s*(?:of|=|:|to)?\s*-\d|(?:^|\s)-\d+(?:\.\d+)?\s*m?\s*(?:wide|tall|deep|thick)\b/.test(text)) unsupported('Dimensions must be positive.');
  return result;
}
