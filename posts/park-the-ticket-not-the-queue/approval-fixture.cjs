'use strict';
// Experimental, network-free reference fixture. Not a production AW adapter.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { spawnSync, execFileSync } = require('node:child_process');
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const write = (file, data) => fs.writeFileSync(file, JSON.stringify(data), { flag: 'wx' });
const key = data => createHash('sha256').update(JSON.stringify(data)).digest('hex');

if (process.argv[2] === '--worker') {
  const dir = process.argv[3];
  const request = read(path.join(dir, 'request.json'));
  const approval = JSON.parse(process.argv[4]);
  if (!approval || approval.decision !== 'allow' ||
      ['run', 'ticket', 'action', 'target', 'revision'].some(k => approval[k] !== request[k])) {
    console.log(approval?.decision === 'deny' ? 'denied' : 'blocked');
    process.exit(0);
  }
  const checkpoint = path.join(dir, 'checkpoint.json');
  if (fs.existsSync(checkpoint)) {
    console.log('already-checkpointed');
    process.exit(0);
  }
  const event = path.join(dir, 'connector', key(request) + '.json');
  let added = false;
  try { write(event, request); added = true; }
  catch (err) {
    if (err.code !== 'EEXIST') throw err;
    assert.deepEqual(read(event), request);
  }
  if (process.argv[5] === 'interrupt') process.exit(86);
  write(checkpoint, { request_key: key(request) });
  console.log(added ? 'applied' : 'recovered-existing-receipt');
  process.exit(0);
}

const [repoArg, replayArg] = process.argv.slice(2);
assert(repoArg && replayArg, 'usage: node approval-fixture.cjs <AW checkout> <replay.json>');
const repo = path.resolve(repoArg);
const source = JSON.parse(fs.readFileSync(replayArg, 'utf8'));
const { batch, eligible } = require(path.join(repo, 'test/skills/fixtures/manage-pilot.js'));
const [a, b, c] = batch.tickets;
const report = {
  revision: execFileSync('git', ['-C', repo, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
  runner: process.versions.node,
  arms: {},
  observed_operator_minutes: null,
  limitations: ['The connector, approvals, receipts and restart logic are fixture code, not the merged skill.',
    'The shipped deterministic replay supplies real Git revisions and the eligibility helper; no live agent or service.',
    'Forced process exit occurs after a closed file write. Not evidence for concurrent dispatch, power loss or remote durability.']
};

for (const name of ['baseline', 'batch']) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aw-action-'));
  const connector = path.join(root, 'connector');
  fs.mkdirSync(connector);
  const results = Object.fromEntries(source[name].results.map(r => [r.id, r]));
  const request = { run: name, ticket: a.id, action: 'record', target: 'fixture://sample', revision: results[a.id].candidate };
  write(path.join(root, 'request.json'), request);
  const valid = { ...request, decision: 'allow' };
  const accepted = new Map();
  const blocked = new Set([a.id]);
  const order = [];
  const eligibility = {};
  function ready() { return batch.tickets.filter(t => eligible(t, accepted, blocked)).map(t => t.id); }
  function accept(ticket) {
    assert(eligible(ticket, accepted, blocked), ticket.id + ' not eligible');
    const row = results[ticket.id];
    if (ticket === c) assert.equal(row.base, accepted.get(a.id));
    assert.equal(row.evidence.result, 'pass');
    accepted.set(ticket.id, row.candidate);
    order.push(ticket.id);
  }
  function run(approval, expected, effectCount, interrupt) {
    const child = spawnSync(process.execPath,
      [__filename, '--worker', root, JSON.stringify(approval), ...(interrupt ? ['interrupt'] : [])],
      { encoding: 'utf8' });
    assert.equal(child.status, interrupt ? 86 : 0, child.stderr);
    if (!interrupt) assert.equal(child.stdout.trim(), expected);
    assert.equal(fs.readdirSync(connector).length, effectCount);
    if (effectCount) assert.deepEqual(read(path.join(connector, key(request) + '.json')), request);
    return { outcome: expected, writes: effectCount };
  }
  const cases = {};
  eligibility.beforeApproval = ready();
  assert.deepEqual(eligibility.beforeApproval, [b.id]);
  cases.missing = run(null, 'blocked', 0);
  cases.denied = run({ ...valid, decision: 'deny' }, 'denied', 0);
  cases.wrongRevision = run({ ...valid, revision: results[b.id].candidate }, 'blocked', 0);
  cases.wrongTarget = run({ ...valid, target: 'fixture://other' }, 'blocked', 0);
  cases.wrongAction = run({ ...valid, action: 'delete' }, 'blocked', 0);
  cases.otherRun = run({ ...valid, run: 'unrelated-batch' }, 'blocked', 0);
  assert(!fs.existsSync(path.join(root, 'checkpoint.json')));
  // Fresh synthetic operator approval for a new attempt; no auto-retry or fallback after denial.
  if (name === 'batch') accept(b);
  cases.validInterrupted = run(valid, 'interrupted-after-write-before-checkpoint', 1, true);
  assert(!fs.existsSync(path.join(root, 'checkpoint.json')));
  assert(!eligible(c, accepted, blocked));
  cases.restartUnapproved = run(null, 'blocked', 1);
  cases.restartApproved = run(valid, 'recovered-existing-receipt', 1);
  assert.deepEqual(read(path.join(root, 'checkpoint.json')), { request_key: key(request) });
  cases.secondRestart = run(valid, 'already-checkpointed', 1);
  assert(!eligible(c, accepted, blocked));
  blocked.delete(a.id);
  assert(!eligible(c, accepted, blocked));
  accept(a);
  if (name === 'baseline') accept(b);
  assert.deepEqual(ready().filter(id => !accepted.has(id)), [c.id]);
  accept(c);
  assert.deepEqual(order, source[name].results.map(r => r.id));
  report.arms[name] = { request, cases, order,
    eligible_before_approval: eligibility.beforeApproval,
    C_base_matches_accepted_A: true, simulated_start_approvals: source[name].scripted_decision_model.start_permissions };
}
console.log(JSON.stringify(report, null, 2));
