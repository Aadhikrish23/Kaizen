// One-off generator: turns prisma/schema.raw.prisma (camelCase) into prisma/schema.prisma with snake_case @map on columns.
import { readFileSync, writeFileSync } from 'node:fs';
const snake = (s) => s.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase();
const out = readFileSync('prisma/schema.raw.prisma', 'utf8').split(/\r?\n/).map((line) => {
  const m = line.match(/^(\s+)([a-z][A-Za-z0-9]*)(\s+)([A-Z][A-Za-z0-9]*(?:\[\]|\?)?)(.*)$/);
  if (!m || /@relation/.test(line) || /^\s+(provider|url|schemas|previewFeatures)\b/.test(line)) return line;
  const [, ind, name, sp, type, rest] = m;
  if (['RefreshToken[]', 'User'].includes(type) || /^[A-Z]\w*\[\]$/.test(type) && !/^(String|Float|Int|Boolean|DateTime|Json)/.test(type)) return line;
  if (/^(String|Float|Int|Boolean|DateTime|Json)/.test(type) && snake(name) !== name) return `${ind}${name}${sp}${type}${rest} @map("${snake(name)}")`;
  return line;
}).join('\n');
writeFileSync('prisma/schema.prisma', out);
