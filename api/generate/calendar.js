import handler from './[...path].js';
export default function(req, res) { req.query.path = ['calendar']; return handler(req, res); }
