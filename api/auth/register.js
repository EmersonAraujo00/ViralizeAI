import handler from './[...path].js';
export default function(req, res) { req.query.path = ['register']; return handler(req, res); }
