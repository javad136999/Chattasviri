module.exports = function health(_request, response) {
  response.status(200).json({ ok: true, service: 'randchat-frontend', realtime: 'external-websocket-required' });
};
