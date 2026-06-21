import handler from './[...path].js';
export default function(req, res) { req.query.path = ['caption']; return handler(req, res); }
