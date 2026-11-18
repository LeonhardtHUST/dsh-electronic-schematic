'use strict';

const HAN_CHARACTER = /\p{Script=Han}/u;

/**
 * Angular convention requires a subject; this project additionally requires the
 * subject to contain at least one Han character so the history stays readable
 * for the Chinese-speaking maintainers.
 *
 * @type {import('@commitlint/types').Rule}
 */
function subjectHasHan({ subject }) {
  const text = (subject ?? '').trim();
  if (!text) {
    return [false, 'subject 不能为空'];
  }
  if (!HAN_CHARACTER.test(text)) {
    return [false, 'subject 必须包含至少一个汉字，例如 "feat: 添加原理图校验"'];
  }
  return [true];
}

module.exports = {
  extends: ['@commitlint/config-angular'],
  plugins: [
    {
      rules: {
        'subject-has-han': subjectHasHan,
      },
    },
  ],
  rules: {
    'subject-has-han': [2, 'always'],
  },
};
