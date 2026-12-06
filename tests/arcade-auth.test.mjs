import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {runInNewContext} from 'node:vm';

const create = runInNewContext(
  readFileSync(new URL('../arcade-auth.js', import.meta.url), 'utf8') + '\ncreateArcadeAuth;'
);
const email = 'player@example.com';
const confirmed = {access_token:'access', refresh_token:'refresh', user:{id:'original', is_anonymous:false}};

function fixture(verified = confirmed) {
  const calls = [], saved = [];
  const request = async (...args) => {
    calls.push(args);
    if (args[0] === '/auth/v1/verify') return verified;
    if (args[4] === 'GET') return {id:'original', is_anonymous:true};
    return {};
  };
  return {
    auth:create(request, async () => ({access_token:'current'}), value => saved.push(value)),
    calls, saved
  };
}

test('linking updates the signed-in identity and retains its id', async () => {
  const {auth, calls, saved} = fixture();
  await auth.send('link', email);
  assert.deepEqual(JSON.parse(JSON.stringify(calls[1].slice(0, 3))), ['/auth/v1/user', {email}, 'current']);
  assert.equal(calls[1][4], 'PUT');
  await auth.verify('link', email, '123456');
  assert.equal(calls[3][1].type, 'email_change');
  assert.deepEqual(saved, [confirmed]);
});

test('a code that returns another account never replaces a linked session', async () => {
  const {auth, saved} = fixture({...confirmed, user:{id:'different'}});
  await assert.rejects(auth.verify('link', email, '123456'), /could not be confirmed/);
  assert.equal(saved.length, 0);
});

test('sign-in and recovery never implicitly create users', async () => {
  const {auth, calls, saved} = fixture();
  await auth.send('signin', email);
  await auth.send('create', email);
  assert.equal(calls[0][1].create_user, false);
  assert.equal(calls[1][1].create_user, true);
  await auth.verify('signin', email, '123456');
  assert.equal(calls[2][1].type, 'email');
  await auth.signOut();
  assert.equal(calls[3][0], '/auth/v1/logout?scope=local');
  assert.deepEqual(saved, [confirmed, null]);
});

test('revoking other sessions preserves the current session', async () => {
  const {auth,calls,saved} = fixture();
  await auth.signOut('others');
  assert.equal(calls[0][0], '/auth/v1/logout?scope=others');
  assert.deepEqual(saved, []);
  await auth.signOut('global');
  assert.equal(calls[1][0], '/auth/v1/logout?scope=global');
  assert.deepEqual(saved, [null]);
  await assert.rejects(auth.signOut('unknown'), /valid sign-out scope/);
  assert.equal(calls.length,2);
});
