import handler from './[...path].js';
export default function(req, res) { req.query.path = ['login']; return handler(req, res); }
