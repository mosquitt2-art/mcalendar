const layer = (files, regex, message, globals = {}) => ({
  files,
  languageOptions: { globals },
  rules: { 'no-restricted-imports': ['error', { patterns: [{ regex, message }] }] },
});
const node = {
  console: 'readonly', process: 'readonly', Buffer: 'readonly', URL: 'readonly',
  fetch: 'readonly', setTimeout: 'readonly', clearTimeout: 'readonly',
};

export default [
  {
    files: ['**/*.js'],
    languageOptions: { globals: { Intl: 'readonly' } },
    rules: { 'no-undef': 'error', 'no-unused-vars': 'error', eqeqeq: 'error' },
  },
  { files: ['src/main.js', 'test/**/*.js'], languageOptions: { globals: node } },
  layer(['src/domain/**/*.js'], '^(?!\\./[^/]+$)',
    'domain은 domain만 import한다 (L-01)'),
  layer(['src/application/**/*.js'], '^(?!(\\./|\\.\\./domain/)[^/]+$)',
    'application은 application과 domain만 import한다 (L-01)', { console: 'readonly' }),
  layer(['src/infrastructure/**/*.js'], '^\\..*/(application/|http/|main\\.js$)',
    'infrastructure는 infrastructure, domain, 외부 패키지만 import한다 (L-01)', node),
  layer(['src/http/*.js'],
    '^(?!express$|\\./(routes/)?[^/]+$|\\.\\./application/[^/]+$|\\.\\./domain/errors\\.js$)',
    'http는 http, application, domain/errors.js, express만 import한다 (L-01)', node),
  layer(['src/http/routes/*.js'],
    '^(?!express$|\\.\\.?/[^/]+$|\\.\\./\\.\\./application/[^/]+$|\\.\\./\\.\\./domain/errors\\.js$)',
    'http는 http, application, domain/errors.js, express만 import한다 (L-01)', node),
];
