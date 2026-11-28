const { Op, fn, col, literal } = require("sequelize");
const {
  User,
  Shop,
  ShopProduct,
  ShopReview,
  Order,
  RotejoRide,
  RotejoProfile,
  sequelize,
} = require("../models");
const { ROLES, ADMIN_ROLES, SHOP_MEMBER_ROLES } = require("../utils/roles");

const findShopFor = (user) => {
  if (user.role === ROLES.SHOP_OWNER) return Shop.findOne({ where: { owner_id: user.id } });
  if (SHOP_MEMBER_ROLES.includes(user.role) && user.shop_id && user.created_by) {
    return Shop.findOne({ where: { id: user.shop_id, owner_id: user.created_by } });
  }
  return null;
};

const RANGES = {
  "7d": 7,
  "30d": 30,
  "90d": 90,
};

const startOfDay = (date) => {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
};

const addDays = (date, days) => {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
};

const dayKey = (value) => {
  const d = value instanceof Date ? value : new Date(value);
  return d.toISOString().slice(0, 10);
};

const fillDays = (since, days, rows, mapRow) => {
  const byDay = new Map(rows.map((row) => [dayKey(row.day), mapRow(row)]));
  const series = [];
  for (let i = 0; i < days; i += 1) {
    const day = dayKey(addDays(since, i));
    series.push({ day, ...(byDay.get(day) || mapRow(null)) });
  }
  return series;
};

const groupCount = (rows, key = "key") =>
  rows.map((row) => ({
    key: row[key],
    count: Number(row.count || 0),
  }));

const money = (value) => Math.round(Number(value || 0) * 100) / 100;

const pctChange = (current, previous) => {
  if (previous === 0) return current > 0 ? 100 : 0;
  return Math.round(((current - previous) / previous) * 1000) / 10;
};

const getOverview = async (req, res) => {
  try {
    const rangeKey = RANGES[req.query.range] ? req.query.range : "30d";
    const days = RANGES[rangeKey];
    const since = startOfDay(addDays(new Date(), -(days - 1)));
    const previousSince = startOfDay(addDays(since, -days));
    const previousUntil = since;
    const inRange = { [Op.gte]: since };
    const inPrevious = { [Op.gte]: previousSince, [Op.lt]: previousUntil };

    const [
      totalUsers,
      activeUsers,
      usersByRole,
      newUsersRows,
      prevNewUsers,
      totalShops,
      newShops,
      prevNewShops,
      totalProducts,
      activeProducts,
      orderTotals,
      prevOrderTotals,
      ordersByStatus,
      ordersByPayment,
      orderSeriesRows,
      topShopsRows,
      rideTotals,
      prevRideTotals,
      ridesByStatus,
      rideSeriesRows,
      riderByStatus,
      onlineRiders,
      reviewStats,
      recentReviews,
    ] = await Promise.all([
      User.count(),
      User.count({ where: { is_active: true } }),
      User.findAll({
        attributes: ["role", [fn("COUNT", col("id")), "count"]],
        group: ["role"],
        raw: true,
      }),
      User.findAll({
        attributes: [[fn("date_trunc", "day", col("createdAt")), "day"], [fn("COUNT", col("id")), "count"]],
        where: { createdAt: inRange },
        group: [fn("date_trunc", "day", col("createdAt"))],
        order: [[fn("date_trunc", "day", col("createdAt")), "ASC"]],
        raw: true,
      }),
      User.count({ where: { createdAt: inPrevious } }),
      Shop.count(),
      Shop.count({ where: { createdAt: inRange } }),
      Shop.count({ where: { createdAt: inPrevious } }),
      ShopProduct.count(),
      ShopProduct.count({ where: { is_available: true } }),
      Order.findOne({
        attributes: [
          [fn("COUNT", col("id")), "count"],
          [fn("COALESCE", fn("SUM", col("total")), 0), "revenue"],
          [
            fn(
              "COUNT",
              literal(`CASE WHEN status = 'delivered' THEN 1 END`)
            ),
            "delivered",
          ],
          [
            fn(
              "COUNT",
              literal(`CASE WHEN status = 'cancelled' THEN 1 END`)
            ),
            "cancelled",
          ],
          [
            fn(
              "COUNT",
              literal(`CASE WHEN status NOT IN ('delivered', 'cancelled') THEN 1 END`)
            ),
            "open",
          ],
        ],
        where: { createdAt: inRange },
        raw: true,
      }),
      Order.findOne({
        attributes: [
          [fn("COUNT", col("id")), "count"],
          [fn("COALESCE", fn("SUM", col("total")), 0), "revenue"],
        ],
        where: { createdAt: inPrevious },
        raw: true,
      }),
      Order.findAll({
        attributes: ["status", [fn("COUNT", col("id")), "count"]],
        where: { createdAt: inRange },
        group: ["status"],
        raw: true,
      }),
      Order.findAll({
        attributes: ["payment_method", [fn("COUNT", col("id")), "count"]],
        where: { createdAt: inRange },
        group: ["payment_method"],
        raw: true,
      }),
      Order.findAll({
        attributes: [
          [fn("date_trunc", "day", col("createdAt")), "day"],
          [fn("COUNT", col("id")), "count"],
          [fn("COALESCE", fn("SUM", col("total")), 0), "revenue"],
        ],
        where: { createdAt: inRange },
        group: [fn("date_trunc", "day", col("createdAt"))],
        order: [[fn("date_trunc", "day", col("createdAt")), "ASC"]],
        raw: true,
      }),
      sequelize.query(
        `
        SELECT s.id, s.name, s.logo_url AS "logoUrl",
               COUNT(o.id)::int AS orders,
               COALESCE(SUM(o.total), 0)::float AS revenue
        FROM shops s
        LEFT JOIN orders o
          ON o.shop_id = s.id AND o."createdAt" >= :since
        GROUP BY s.id
        ORDER BY orders DESC, revenue DESC
        LIMIT 6
        `,
        { replacements: { since }, type: sequelize.QueryTypes.SELECT }
      ),
      RotejoRide.findOne({
        attributes: [
          [fn("COUNT", col("id")), "count"],
          [fn("COALESCE", fn("SUM", col("fare")), 0), "fare"],
          [
            fn("COUNT", literal(`CASE WHEN status = 'completed' THEN 1 END`)),
            "completed",
          ],
          [
            fn("COUNT", literal(`CASE WHEN status = 'cancelled' THEN 1 END`)),
            "cancelled",
          ],
          [
            fn(
              "COUNT",
              literal(`CASE WHEN status IN ('searching','coming','arrived','on_trip') THEN 1 END`)
            ),
            "live",
          ],
        ],
        where: { createdAt: inRange },
        raw: true,
      }),
      RotejoRide.findOne({
        attributes: [
          [fn("COUNT", col("id")), "count"],
          [fn("COALESCE", fn("SUM", col("fare")), 0), "fare"],
        ],
        where: { createdAt: inPrevious },
        raw: true,
      }),
      RotejoRide.findAll({
        attributes: ["status", [fn("COUNT", col("id")), "count"]],
        where: { createdAt: inRange },
        group: ["status"],
        raw: true,
      }),
      RotejoRide.findAll({
        attributes: [
          [fn("date_trunc", "day", col("createdAt")), "day"],
          [fn("COUNT", col("id")), "count"],
          [fn("COALESCE", fn("SUM", col("fare")), 0), "fare"],
        ],
        where: { createdAt: inRange },
        group: [fn("date_trunc", "day", col("createdAt"))],
        order: [[fn("date_trunc", "day", col("createdAt")), "ASC"]],
        raw: true,
      }),
      RotejoProfile.findAll({
        attributes: ["status", [fn("COUNT", col("id")), "count"]],
        group: ["status"],
        raw: true,
      }),
      RotejoProfile.count({ where: { status: "approved", online: true } }),
      ShopReview.findOne({
        attributes: [
          [fn("COUNT", col("id")), "count"],
          [fn("COALESCE", fn("AVG", col("rating")), 0), "average"],
        ],
        where: { createdAt: inRange },
        raw: true,
      }),
      ShopReview.findAll({
        attributes: ["id", "rating", "comment", "author_name", "is_anonymous", "createdAt"],
        include: [{ model: Shop, as: "shop", attributes: ["id", "name"], required: false }],
        order: [["createdAt", "DESC"]],
        limit: 5,
      }),
    ]);

    const ordersCount = Number(orderTotals?.count || 0);
    const ordersRevenue = money(orderTotals?.revenue);
    const prevOrdersCount = Number(prevOrderTotals?.count || 0);
    const prevOrdersRevenue = money(prevOrderTotals?.revenue);
    const ridesCount = Number(rideTotals?.count || 0);
    const ridesFare = money(rideTotals?.fare);
    const prevRidesCount = Number(prevRideTotals?.count || 0);
    const newUsers = newUsersRows.reduce((sum, row) => sum + Number(row.count || 0), 0);

    const roleMap = Object.fromEntries(usersByRole.map((row) => [row.role, Number(row.count || 0)]));

    return res.status(200).json({
      success: true,
      data: {
        range: rangeKey,
        since: since.toISOString(),
        generatedAt: new Date().toISOString(),
        kpis: {
          users: {
            total: totalUsers,
            active: activeUsers,
            newInRange: newUsers,
            changePct: pctChange(newUsers, prevNewUsers),
          },
          shops: {
            total: totalShops,
            newInRange: newShops,
            changePct: pctChange(newShops, prevNewShops),
            products: totalProducts,
            availableProducts: activeProducts,
          },
          orders: {
            count: ordersCount,
            revenue: ordersRevenue,
            delivered: Number(orderTotals?.delivered || 0),
            cancelled: Number(orderTotals?.cancelled || 0),
            open: Number(orderTotals?.open || 0),
            countChangePct: pctChange(ordersCount, prevOrdersCount),
            revenueChangePct: pctChange(ordersRevenue, prevOrdersRevenue),
            avgOrderValue: ordersCount ? money(ordersRevenue / ordersCount) : 0,
          },
          rides: {
            count: ridesCount,
            fare: ridesFare,
            completed: Number(rideTotals?.completed || 0),
            cancelled: Number(rideTotals?.cancelled || 0),
            live: Number(rideTotals?.live || 0),
            countChangePct: pctChange(ridesCount, prevRidesCount),
            onlineRiders,
          },
          reviews: {
            count: Number(reviewStats?.count || 0),
            average: Math.round(Number(reviewStats?.average || 0) * 10) / 10,
          },
          riders: {
            pending: Number(riderByStatus.find((r) => r.status === "pending")?.count || 0),
            approved: Number(riderByStatus.find((r) => r.status === "approved")?.count || 0),
            rejected: Number(riderByStatus.find((r) => r.status === "rejected")?.count || 0),
          },
        },
        usersByRole: [
          { key: "customers", label: "Customers", count: roleMap[ROLES.CUSTOMER] || 0 },
          { key: "shop_owners", label: "Shop owners", count: roleMap[ROLES.SHOP_OWNER] || 0 },
          { key: "staff", label: "Staff", count: roleMap[ROLES.STAFF] || 0 },
          { key: "shop_riders", label: "Shop riders", count: roleMap[ROLES.SHOP_RIDER] || 0 },
          { key: "rotejo_riders", label: "Rotejo riders", count: roleMap[ROLES.ROTEJO_RIDER] || 0 },
          { key: "super_admins", label: "Super admins", count: roleMap[ROLES.SUPER_ADMIN] || 0 },
        ].filter((row) => row.count > 0),
        ordersByStatus: groupCount(ordersByStatus, "status"),
        ordersByPayment: groupCount(ordersByPayment, "payment_method"),
        ridesByStatus: groupCount(ridesByStatus, "status"),
        ridersByStatus: groupCount(riderByStatus, "status"),
        series: {
          users: fillDays(since, days, newUsersRows, (row) => ({
            count: Number(row?.count || 0),
          })),
          orders: fillDays(since, days, orderSeriesRows, (row) => ({
            count: Number(row?.count || 0),
            revenue: money(row?.revenue),
          })),
          rides: fillDays(since, days, rideSeriesRows, (row) => ({
            count: Number(row?.count || 0),
            fare: money(row?.fare),
          })),
        },
        topShops: topShopsRows.map((row) => ({
          id: row.id,
          name: row.name,
          logoUrl: row.logoUrl,
          orders: Number(row.orders || 0),
          revenue: money(row.revenue),
        })),
        recentReviews: recentReviews.map((review) => {
          const plain = review.get ? review.get({ plain: true }) : review;
          return {
            id: plain.id,
            rating: plain.rating,
            comment: plain.comment,
            author: plain.is_anonymous ? "Anonymous" : plain.author_name || "Customer",
            shop: plain.shop?.name || "Shop",
            createdAt: plain.createdAt,
          };
        }),
      },
    });
  } catch (error) {
    console.error("analytics overview:", error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

const getShopOverview = async (req, res) => {
  try {
    if (!ADMIN_ROLES.includes(req.user.role)) {
      return res.status(403).json({ success: false, message: "Forbidden" });
    }

    const shop = await findShopFor(req.user);
    if (!shop) {
      return res.status(200).json({
        success: true,
        data: { shop: null, range: req.query.range || "30d", generatedAt: new Date().toISOString() },
      });
    }

    const rangeKey = RANGES[req.query.range] ? req.query.range : "30d";
    const days = RANGES[rangeKey];
    const since = startOfDay(addDays(new Date(), -(days - 1)));
    const previousSince = startOfDay(addDays(since, -days));
    const previousUntil = since;
    const shopId = shop.id;
    const inRange = { shop_id: shopId, createdAt: { [Op.gte]: since } };
    const inPrevious = { shop_id: shopId, createdAt: { [Op.gte]: previousSince, [Op.lt]: previousUntil } };

    const [
      orderTotals,
      prevOrderTotals,
      ordersByStatus,
      ordersByPayment,
      orderSeriesRows,
      topProductsRows,
      recentOrders,
      productTotals,
      teamTotals,
      reviewStats,
      ratingAllTime,
      recentReviews,
    ] = await Promise.all([
      Order.findOne({
        attributes: [
          [fn("COUNT", col("id")), "count"],
          [fn("COALESCE", fn("SUM", col("total")), 0), "revenue"],
          [fn("COUNT", literal(`CASE WHEN status = 'delivered' THEN 1 END`)), "delivered"],
          [fn("COUNT", literal(`CASE WHEN status = 'cancelled' THEN 1 END`)), "cancelled"],
          [
            fn("COUNT", literal(`CASE WHEN status NOT IN ('delivered', 'cancelled') THEN 1 END`)),
            "open",
          ],
        ],
        where: inRange,
        raw: true,
      }),
      Order.findOne({
        attributes: [
          [fn("COUNT", col("id")), "count"],
          [fn("COALESCE", fn("SUM", col("total")), 0), "revenue"],
        ],
        where: inPrevious,
        raw: true,
      }),
      Order.findAll({
        attributes: ["status", [fn("COUNT", col("id")), "count"]],
        where: inRange,
        group: ["status"],
        raw: true,
      }),
      Order.findAll({
        attributes: ["payment_method", [fn("COUNT", col("id")), "count"]],
        where: inRange,
        group: ["payment_method"],
        raw: true,
      }),
      Order.findAll({
        attributes: [
          [fn("date_trunc", "day", col("createdAt")), "day"],
          [fn("COUNT", col("id")), "count"],
          [fn("COALESCE", fn("SUM", col("total")), 0), "revenue"],
        ],
        where: inRange,
        group: [fn("date_trunc", "day", col("createdAt"))],
        order: [[fn("date_trunc", "day", col("createdAt")), "ASC"]],
        raw: true,
      }),
      sequelize.query(
        `
        SELECT
          COALESCE(oi.product_id::text, oi.name) AS id,
          COALESCE(oi.name, 'Product') AS name,
          MAX(oi.image) AS image,
          SUM(oi.quantity)::int AS quantity,
          COALESCE(SUM(oi.subtotal), 0)::float AS revenue
        FROM order_items oi
        INNER JOIN orders o ON o.id = oi.order_id
        WHERE o.shop_id = :shopId AND o."createdAt" >= :since
        GROUP BY COALESCE(oi.product_id::text, oi.name), COALESCE(oi.name, 'Product')
        ORDER BY quantity DESC, revenue DESC
        LIMIT 6
        `,
        { replacements: { shopId, since }, type: sequelize.QueryTypes.SELECT }
      ),
      Order.findAll({
        attributes: ["id", "order_number", "status", "total", "payment_method", "createdAt"],
        include: [{ model: User, as: "customer", attributes: ["id", "full_name", "phone"] }],
        where: { shop_id: shopId },
        order: [["createdAt", "DESC"]],
        limit: 6,
      }),
      ShopProduct.findOne({
        attributes: [
          [fn("COUNT", col("id")), "total"],
          [fn("COUNT", literal(`CASE WHEN is_available THEN 1 END`)), "available"],
        ],
        where: { shop_id: shopId },
        raw: true,
      }),
      User.findAll({
        attributes: ["role", [fn("COUNT", col("id")), "count"]],
        where: {
          is_active: true,
          [Op.or]: [
            { id: shop.owner_id },
            { shop_id: shopId, role: SHOP_MEMBER_ROLES },
          ],
        },
        group: ["role"],
        raw: true,
      }),
      ShopReview.findOne({
        attributes: [
          [fn("COUNT", col("id")), "count"],
          [fn("COALESCE", fn("AVG", col("rating")), 0), "average"],
        ],
        where: { shop_id: shopId, createdAt: { [Op.gte]: since } },
        raw: true,
      }),
      ShopReview.findOne({
        attributes: [
          [fn("COUNT", col("id")), "count"],
          [fn("COALESCE", fn("AVG", col("rating")), 0), "average"],
        ],
        where: { shop_id: shopId },
        raw: true,
      }),
      ShopReview.findAll({
        attributes: ["id", "rating", "comment", "author_name", "is_anonymous", "createdAt"],
        where: { shop_id: shopId },
        order: [["createdAt", "DESC"]],
        limit: 5,
      }),
    ]);

    const ordersCount = Number(orderTotals?.count || 0);
    const ordersRevenue = money(orderTotals?.revenue);
    const prevOrdersCount = Number(prevOrderTotals?.count || 0);
    const prevOrdersRevenue = money(prevOrderTotals?.revenue);
    const roleMap = Object.fromEntries(teamTotals.map((row) => [row.role, Number(row.count || 0)]));

    return res.status(200).json({
      success: true,
      data: {
        range: rangeKey,
        since: since.toISOString(),
        generatedAt: new Date().toISOString(),
        shop: {
          id: shop.id,
          name: shop.name,
          logoUrl: shop.logo_url,
          categories: shop.categories || [],
        },
        kpis: {
          orders: {
            count: ordersCount,
            revenue: ordersRevenue,
            delivered: Number(orderTotals?.delivered || 0),
            cancelled: Number(orderTotals?.cancelled || 0),
            open: Number(orderTotals?.open || 0),
            countChangePct: pctChange(ordersCount, prevOrdersCount),
            revenueChangePct: pctChange(ordersRevenue, prevOrdersRevenue),
            avgOrderValue: ordersCount ? money(ordersRevenue / ordersCount) : 0,
          },
          products: {
            total: Number(productTotals?.total || 0),
            available: Number(productTotals?.available || 0),
          },
          team: {
            staff: roleMap[ROLES.STAFF] || 0,
            riders: roleMap[ROLES.SHOP_RIDER] || 0,
            total: (roleMap[ROLES.STAFF] || 0) + (roleMap[ROLES.SHOP_RIDER] || 0) + (roleMap[ROLES.SHOP_OWNER] || 0),
          },
          reviews: {
            count: Number(reviewStats?.count || 0),
            average: Math.round(Number(reviewStats?.average || 0) * 10) / 10,
            allTimeCount: Number(ratingAllTime?.count || 0),
            allTimeAverage: Math.round(Number(ratingAllTime?.average || 0) * 10) / 10,
          },
        },
        ordersByStatus: groupCount(ordersByStatus, "status"),
        ordersByPayment: groupCount(ordersByPayment, "payment_method"),
        series: {
          orders: fillDays(since, days, orderSeriesRows, (row) => ({
            count: Number(row?.count || 0),
            revenue: money(row?.revenue),
          })),
        },
        topProducts: topProductsRows.map((row) => ({
          id: row.id,
          name: row.name,
          image: row.image,
          quantity: Number(row.quantity || 0),
          revenue: money(row.revenue),
        })),
        recentOrders: recentOrders.map((order) => {
          const plain = order.get ? order.get({ plain: true }) : order;
          return {
            id: plain.id,
            number: plain.order_number,
            status: plain.status,
            total: money(plain.total),
            payment: plain.payment_method,
            customer: plain.customer?.full_name || "Customer",
            createdAt: plain.createdAt,
          };
        }),
        recentReviews: recentReviews.map((review) => {
          const plain = review.get ? review.get({ plain: true }) : review;
          return {
            id: plain.id,
            rating: plain.rating,
            comment: plain.comment,
            author: plain.is_anonymous ? "Anonymous" : plain.author_name || "Customer",
            createdAt: plain.createdAt,
          };
        }),
      },
    });
  } catch (error) {
    console.error("shop analytics overview:", error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

module.exports = { getOverview, getShopOverview };
