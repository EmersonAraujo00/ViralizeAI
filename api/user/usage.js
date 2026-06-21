import handler from './[...path].js';
export default function(req, res) { req.query.path = ['usage']; return handler(req, res); }
