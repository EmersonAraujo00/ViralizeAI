import handler from './[...path].js';
export default function(req, res) { req.query.path = ['profile']; return handler(req, res); }
