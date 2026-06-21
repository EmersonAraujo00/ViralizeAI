import handler from './[...path].js';
export default function(req, res) { req.query.path = ['image']; return handler(req, res); }
