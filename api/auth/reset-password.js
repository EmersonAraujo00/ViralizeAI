import handler from './[...path].js';
export default function(req, res) { req.query.path = ['reset-password']; return handler(req, res); }
