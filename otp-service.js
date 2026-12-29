const crypto = require('crypto');

/** Cryptographically strong 6-digit OTP */
const generateOTP = () => {
  return crypto.randomInt(100000, 1000000).toString();
};

/** Constant-time OTP verification */
const verifyOTP = (storedOTP, providedOTP) => {
  if (typeof storedOTP !== 'string' || typeof providedOTP !== 'string') return false;
  const a = Buffer.from(storedOTP, 'utf8');
  const b = Buffer.from(providedOTP, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
};

/** Optional Twilio SMS sender (only used when credentials are configured) */
const sendOTP = async (phoneNumber, otp) => {
  const accountSid = process.env.TWILIO_ACCOUNT_SID;
  const authToken = process.env.TWILIO_AUTH_TOKEN;
  const fromNumber = process.env.TWILIO_PHONE_NUMBER;

  if (!accountSid || !authToken || !fromNumber) {
    return false;
  }

  try {
    const twilio = require('twilio');
    const client = twilio(accountSid, authToken);
    await client.messages.create({
      body: `Your Surakhsa Core verification code is: ${otp}`,
      from: fromNumber,
      to: phoneNumber,
    });
    return true;
  } catch (error) {
    console.error('SMS Error:', error.message);
    return false;
  }
};

module.exports = { generateOTP, verifyOTP, sendOTP };
