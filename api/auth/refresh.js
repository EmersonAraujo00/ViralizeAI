import handler from './[...path].js';
export default function(req, res) { req.query.path = ['refresh']; return handler(req, res); }
