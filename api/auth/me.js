import handler from './[...path].js';
export default function(req, res) { req.query.path = ['me']; return handler(req, res); }
