import handler from './[...path].js';
export default function(req, res) { req.query.path = ['oauth']; return handler(req, res); }
