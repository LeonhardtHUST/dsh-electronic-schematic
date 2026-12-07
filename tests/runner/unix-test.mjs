import baseTest from 'node:test';

const reason = 'the standalone runner uses Unix sockets and is unsupported on Windows';

/** Register a test that is skipped on platforms without Unix sockets. */
export default function test(name, options, fn) {
  if (typeof options === 'function') {
    return baseTest(name, { skip: process.platform === 'win32' ? reason : false }, options);
  }
  return baseTest(
    name,
    { ...options, skip: process.platform === 'win32' ? reason : options.skip },
    fn,
  );
}
