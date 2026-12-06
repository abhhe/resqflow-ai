const mongoose = require('mongoose');

const connectDB = async () => {
  const isProduction = process.env.NODE_ENV === 'production';
  const mongoUri = process.env.MONGODB_URI || process.env.DATABASE_URL;

  // If no external MongoDB URI is provided, run cleanly on the file-backed Persistent Disk / hybrid store
  if (!mongoUri) {
    console.log('No MONGODB_URI/DATABASE_URL configured; running with file-backed Persistent Disk + in-memory hybrid store.');
    return;
  }

  const uri = mongoUri;

  // Log a sanitized version of the URI (hide password)
  const sanitized = uri.replace(/:([^@/]+)@/, ':****@');
  console.log(`Attempting MongoDB connection to: ${sanitized}`);

  const MAX_RETRIES = isProduction ? 5 : 1;
  let lastError;

  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    try {
      const conn = await mongoose.connect(uri, {
        serverSelectionTimeoutMS: isProduction ? 10000 : 1500
      });
      console.log(`MongoDB Connected: ${conn.connection.host}`);
      return; // success
    } catch (error) {
      lastError = error;
      console.error(`MongoDB connection attempt ${attempt}/${MAX_RETRIES} failed: ${error.message}`);
      if (attempt < MAX_RETRIES) {
        const delay = Math.min(1000 * Math.pow(2, attempt - 1), 10000); // 1s, 2s, 4s, 8s, 10s
        console.log(`Retrying in ${delay / 1000}s...`);
        await new Promise(resolve => setTimeout(resolve, delay));
      }
    }
  }

  // All retries exhausted: fall back gracefully to file-backed store instead of crashing
  console.warn(`MongoDB unavailable after ${MAX_RETRIES} attempt(s): ${lastError.message}`);
  console.log('Continuing with file-backed Persistent Disk + in-memory hybrid store.');
};

module.exports = connectDB;
