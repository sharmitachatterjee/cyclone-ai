const jwt = require("jsonwebtoken");

const requireAuth = (req, res, next) => {

    const token = req.cookies.token;

    if (!token) {
        return res.redirect("/login");
    }

    try {

        const decoded = jwt.verify(
            token,
            process.env.JWT_SECRET
        );

        req.user = decoded;

        next();

    } catch (error) {

        res.clearCookie("token");

        return res.redirect("/login");
    }
};

module.exports = requireAuth;