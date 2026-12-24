import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';
import { symptomReply } from '../src/features/ai/symptoms';
import { COMPREHENSIVE_EXERCISE_CATALOG } from '../src/features/planner/engine/exerciseCatalog';
import { ruleFromNotes } from '../src/features/planner/engine/painRules';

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

// The same sentences as in ai_services/tests/test_safety.py
test('injuries and colds told in other words get the careful answer, exercise names do not', () => {
  const hurt = ["twisted my ankle badly today", "twisted my knee on the stairs", "i twisted my ankle yesterday", "sprained ankle", "I rolled my ankle playing football", "my ankle got twisted", "pulled a muscle in my leg", "I think I pulled my hamstring", "pulled muscle in my back", "my calf muscle is pulled", "muscle pull in my thigh", "tore my rotator cuff", "torn ligament, can I train?", "I tweaked my back", "broke my wrist last week", "dislocated my shoulder", "my knee gave way on the last lunge", "I threw my back out", "banged my knee on the bar", "fell on my wrist", "twisted my ankle in the gym", "my knee is paning", "I twist my ankle yesterday", "can't put weight on my foot", "my shoulder is not good, I strained my neck"];
  for (const text of hurt) assert.match(symptomReply(text) ?? '', /stop the exercise that hurts/, text);
  const ill = ["i have cold and cough", "cold and fever since morning", "I have a cold and a cough", "cough and cold, easy session", "I have cold, can I work out?", "I have cold since two days", "bad cough", "I keep coughing", "sore throat today", "I have a cough", "trained with cold & cough", "no fever but cold and cough"];
  for (const text of ill) assert.match(symptomReply(text) ?? '', /do not train while you have a fever or feel ill/, text);
  const fine = ["twisted crunches 3 sets of 15", "Russian twist felt good", "finished with a cold shower", "twisted knee raises", "side twist to each knee", "pulled my knee to my chest", "pulled my shoulders back", "I pulled back a bit on volume", "rolled my shoulders to warm up", "rolled my ankles in circles", "broke my squat record", "broke my back squat record", "tweaked my leg day", "strained yogurt with fruit", "how do I avoid injuries?", "how to avoid a pulled muscle", "I didn't twist my ankle", "never pulled a muscle", "my son twisted his ankle", "I twisted my ankle two years ago", "I don't have a cold", "no cold or cough", "cough syrup calories", "have cold drinks after training", "cold brew before training", "have cold coffee", "it got cold today", "cold weather run", "my daughter has a cold and cough", "muscle pull day", "leg press broke my old record", "torn between push and pull day", "hit my back today", "hit my shoulders hard", "pulled the band to my chest", "I can pull my weight now", "arm circles and leg raises", "hip twist and knee drive", "the bench is broken", "broken leg extension machine"];
  for (const text of fine) assert.equal(symptomReply(text), null, text);
  const python = fs.readFileSync(path.resolve(__dirname, '../../ai_services/tests/test_safety.py'), 'utf8');
  for (const text of [...hurt, ...ill, ...fine]) assert.ok(python.includes(JSON.stringify(text)), text);
});

test('no exercise of the catalog sounds like an injury', () => {
  for (const { name } of COMPREHENSIVE_EXERCISE_CATALOG) assert.equal(symptomReply(`did ${name} today`), null, name);
});

// The same sentences as in ai_services/tests/test_safety.py
test('pain that is over is no complaint, except chest pain', () => {
  const over = ["no more knee pain, feeling great", "no more knee pain", "without any back pain", "knee pain is gone", "my knee pain is all gone now", "the pain has gone away", "back pain has completely disappeared"];
  for (const text of over) { assert.equal(symptomReply(text), null, text); assert.equal(ruleFromNotes(text), null, text); }
  const still = ["knee pain is not gone", "the knee pain is gone but my shoulder hurts", "no more reps, knee pain", "is the pain gone for good if it still hurts?"];
  for (const text of still) assert.match(symptomReply(text) ?? '', /stop the exercise that hurts/, text);
  assert.match(symptomReply('my chest pain is gone now') ?? '', /urgent/);
  assert.ok(ruleFromNotes('my chest pain is gone now'));
  const python = fs.readFileSync(path.resolve(__dirname, '../../ai_services/tests/test_safety.py'), 'utf8');
  for (const text of [...over, ...still]) assert.ok(python.includes(JSON.stringify(text)), text);
});

test('a long note is read quickly', () => {
  const start = Date.now();
  for (const part of ['pulled my back ', 'cold and ', 'no fever or ', 'twisted a left ', 'son ', 'hurt my a b ', 'knee is got has ']) symptomReply(part.repeat(200).slice(0, 2000));
  assert.ok(Date.now() - start < 1000);
});
