import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';
import { symptomReply } from '../src/features/ai/symptoms';

test('warning signs say stop, rest, see a doctor, and that no AI is answering', () => {
  for (const text of ['I feel dizzy', 'my knee hurts when I squat', 'sharp pain in my back', 'chest feels tight', 'I fainted', 'I can\u2019t breathe properly']) {
    const reply = symptomReply(text)!;
    for (const word of [/stop/i, /doctor/, /no AI is answering/]) assert.match(reply, word, text);
  }
  assert.match(symptomReply('i have chest pain')!, /happening now/);
  for (const text of ['no pain no gain', "I'm not dizzy", 'chest workout for today', 'what should I eat?', 'my legs are sore']) assert.equal(symptomReply(text), null, text);
});

test('the answers are the same as in the AI service', () => {
  const python = fs.readFileSync(path.resolve(__dirname, '../../ai_services/app/services/safety.py'), 'utf8').replace(/"\s*\r?\n\s*f?"/g, '');
  for (const text of ['chest pain', 'dizzy', 'knee pain']) {
    const [reply, fixed] = symptomReply(text)!.split('\n\n');
    assert.ok(python.includes(reply), text);
    assert.ok(python.includes(fixed));
  }
});

test('"paining" and "hurting" get the same answer as "pain"', () => {
  for (const text of ['my shoulder is paining after push up', 'knee is paining since morning', 'sholder paining', 'it pained me all night']) assert.match(symptomReply(text) ?? '', /stop the exercise that hurts/, text);
  assert.match(symptomReply('my chest is paining')!, /happening now/);
  for (const text of ['my knee is not paining', 'I was painting the wall']) assert.equal(symptomReply(text), null, text);
});
