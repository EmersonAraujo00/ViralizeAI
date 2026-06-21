import handler from './[...path].js';
export default function(req, res) { req.query.path = ['competitor']; return handler(req, res); }
