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
  for (const text of ['chest pain', 'dizzy', 'knee pain', 'fever']) {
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

// The same sentences as in ai_services/tests/test_safety.py
test('no training with a fever or another acute illness, without false alarms', () => {
  const ill = ["i have fever can i do workout", "Can I exercise with a fever?", "I'm feeling feverish today", "having high fever since yesterday", "running a temperature, should I train?", "I have the flu", "I got covid last week", "I have loose motions", "I'm sick, should I skip the gym?", "I am not feeling well", "I don't feel well today", "fell ill yesterday", "I caught a cold", "Should I train with a cold?", "my son has a fever and now I have a fever too"];
  for (const text of ill) assert.match(symptomReply(text) ?? '', /do not train while you have a fever or feel ill/, text);
  const fine = ["no fever today", "I don't have a fever", "hay fever season", "cabin fever", "that was a sick workout", "I'm sick of oats", "got a flu shot yesterday", "my daughter has a fever, what can I cook?", "I had covid two years ago", "I had the flu last year", "finish with a cold shower", "have a cold coffee before training", "what temperature should my room be?", "bake at a high temperature", "I still have to fill my bottle", "my hill sprint"];
  for (const text of fine) assert.equal(symptomReply(text), null, text);
  assert.match(symptomReply('I have a fever and chest pain')!, /happening now/);
  const python = fs.readFileSync(path.resolve(__dirname, '../../ai_services/tests/test_safety.py'), 'utf8');
  for (const text of [...ill, ...fine]) assert.ok(python.includes(JSON.stringify(text)), text);
});
