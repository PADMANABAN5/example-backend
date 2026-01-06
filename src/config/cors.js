const cors = require("cors");
 
const corsOptions = {
  origin: (origin, callback) => {
    if (!origin) return callback(null, true);
 
    const allowedOrigins = ["http://localhost:3000", "http://localhost:5173", "https://leaseiq-frontend-ew2h.onrender.com"];
 
    if (allowedOrigins.includes(origin)) {
      callback(null, true);
    } else {
      callback(new Error("Not allowed by CORS"));
    }
  },
  credentials: true,
  methods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: [
    "Content-Type",
    "Authorization",
    "x-user-id",  
     "x-lease-id",
    "x-requested-with",  
    "Accept",
    "Origin"
  ],
  exposedHeaders: ["x-user-id"]
};
 
module.exports = cors(corsOptions);