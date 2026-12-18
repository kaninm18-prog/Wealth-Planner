// Backups (src/19_backup.gs), same as Money Tracker's: a copy of the sheet in "Wealth Planner Backups" on Drive,
// newest 12 kept, LAST_BACKUP recorded, shown by bootstrap. Drive is faked here. Run with `npm test`.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createBackend } = require('./harness');

// A tiny Drive: folders by name, files with a creation time; makeCopy adds a file, setTrashed bins it.
function fakeDrive(context) {
  const folders = {}, made = [];
  let clock = Date.parse('2026-01-01T00:00:00Z');
  const iter = arr => { let i = 0; return { hasNext: () => i < arr.length, next: () => arr[i++] }; };
  const makeFolder = name => {
    const f = { name, files: [], getFiles: () => iter(f.files.filter(x => !x.trashed)) };
    return (folders[name] = f);
  };
  const addFile = (folder, name) => {
    const created = new Date(clock += 60000);
    const file = { name, trashed: false, getDateCreated: () => created, setTrashed(v) { this.trashed = v; } };
    folder.files.push(file);
    return file;
  };
  context.DriveApp = {
    getFoldersByName: n => iter(folders[n] ? [folders[n]] : []),
    createFolder: n => { made.push(n); return makeFolder(n); },
    getFileById: id => ({ makeCopy: (name, folder) => { assert.equal(id, 'test-sheet-id', 'copies this spreadsheet'); return addFile(folder, name); } }),
  };
  return { folders, made, addFile };
}

test('backupNow copies the sheet into "Wealth Planner Backups" (made once) and records the date', () => {
  const b = createBackend({ now: '2026-12-16T05:00:00Z' });
  const drive = fakeDrive(b.context);
  const r = b.api({ action: 'backupNow' });
  assert.ok(r.ok, r.error);
  assert.equal(r.name, 'Wealth Planner (test) - backup 2026-12-16');
  assert.equal(r.last, '2026-12-16');
  assert.deepEqual(drive.made, ['Wealth Planner Backups']);
  b.api({ action: 'backupNow' });
  assert.deepEqual(drive.made, ['Wealth Planner Backups'], 'the folder is reused');
  assert.equal(drive.folders['Wealth Planner Backups'].files.length, 2);
  assert.equal(b.props.LAST_BACKUP, '2026-12-16');
});

test('only the newest 12 copies are kept; older ones go to the Drive bin (not deleted)', () => {
  const b = createBackend({ now: '2026-12-16T05:00:00Z' });
  const drive = fakeDrive(b.context);
  const folder = drive.folders['Wealth Planner Backups'] || b.context.DriveApp.createFolder('Wealth Planner Backups');
  for (let i = 1; i <= 12; i++) drive.addFile(folder, 'old ' + i);
  b.api({ action: 'backupNow' });
  const kept = folder.files.filter(f => !f.trashed).map(f => f.name);
  assert.equal(kept.length, 12);
  assert.ok(kept.includes('Wealth Planner (test) - backup 2026-12-16'), 'the new copy is kept');
  assert.deepEqual(folder.files.filter(f => f.trashed).map(f => f.name), ['old 1'], 'the oldest is binned');
});

test('bootstrap reports the last backup and whether the weekly copy is on', () => {
  const b = createBackend({ now: '2026-12-16T05:00:00Z' });
  assert.deepEqual(JSON.parse(JSON.stringify(b.api({ action: 'bootstrap' }).backup)), { last: '', weekly: false });
  fakeDrive(b.context);
  b.api({ action: 'backupNow' });
  b.props.BACKUP_WEEKLY = 'sunday';
  assert.deepEqual(JSON.parse(JSON.stringify(b.api({ action: 'bootstrap' }).backup)), { last: '2026-12-16', weekly: true });
});

test('a Drive error (e.g. permission not given yet) comes back as an error and records nothing', () => {
  const b = createBackend({ now: '2026-12-16T05:00:00Z' });
  b.context.DriveApp = { getFoldersByName() { throw new Error('You do not have permission to call DriveApp.getFoldersByName'); } };
  const r = b.api({ action: 'backupNow' });
  assert.equal(r.ok, false);
  assert.match(r.error, /permission/);
  assert.equal(b.props.LAST_BACKUP, undefined);
});

test('a backup changes nothing in the sheet', () => {
  const b = createBackend({ now: '2026-12-16T05:00:00Z' });
  b.api({ action: 'addHoldingTxn', type: 'buy', holding: { name: 'PTT', kind: 'stock' }, quantity: 10, price: 30, account: 'KS', date: '2026-12-01' });
  b.api({ action: 'bootstrap' });
  const snap = () => JSON.stringify(Object.keys(b.sheets).sort().map(n => [n, b.sheets[n].rows]));
  const before = snap();
  fakeDrive(b.context);
  assert.ok(b.api({ action: 'backupNow' }).ok);
  assert.equal(snap(), before);
});
