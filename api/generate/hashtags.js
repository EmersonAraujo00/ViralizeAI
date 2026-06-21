import handler from './[...path].js';
export default function(req, res) { req.query.path = ['hashtags']; return handler(req, res); }
