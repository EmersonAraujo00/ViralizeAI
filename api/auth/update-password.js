import handler from './[...path].js';
export default function(req, res) { req.query.path = ['update-password']; return handler(req, res); }
