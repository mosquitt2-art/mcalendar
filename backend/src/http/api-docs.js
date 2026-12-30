import express from 'express';

const ROOT = `${import.meta.dirname}/../..`;

// 이 API는 DELETE도 본문 {}가 필요한데(O-04) Swagger UI는 보내지 않는다
const INITIALIZER = `window.ui = SwaggerUIBundle({
  url: '/api-docs/swagger.yaml',
  dom_id: '#swagger-ui',
  validatorUrl: null,
  requestInterceptor: (request) => {
    // 명세를 읽는 요청에는 method가 없다
    if (request.method && request.method !== 'GET' && !request.body) {
      request.headers['Content-Type'] = 'application/json';
      request.body = '{}';
    }
    return request;
  },
});`;

/** swagger.yaml을 보여 주는 Swagger UI. 개발 환경에서만 쓴다 */
export function apiDocs() {
  const router = express.Router();
  router.get('/swagger.yaml', (req, res) => res.sendFile('swagger.yaml', { root: ROOT }));
  router.get('/swagger-initializer.js', (req, res) => res.type('js').send(INITIALIZER));
  router.use(express.static(`${ROOT}/node_modules/swagger-ui-dist`));
  return router;
}
