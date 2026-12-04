const { redis } = require("./_lib");

module.exports = async (req, res) => {
  try {
    const keys = await redis.keys("slot:*");
    res.status(200).json({ taken: keys.map((k) => k.slice(5)) });
  } catch (e) {
    res.status(200).json({ taken: [] });
  }
};
