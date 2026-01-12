const { getDB } = require("../config/db");
const { ObjectId } = require("mongodb");
const COLLECTION = "tenants";
class TenantModel {
  static create(data, session) {
    return getDB()
      .collection(COLLECTION)
      .insertOne(
        {
          user_id: new ObjectId(data.user_id),
          tenant_name: data.tenant_name,
          organization_id: data.organization_id
            ? new ObjectId(data.organization_id)
            : null, // Save org if exists
          created_at: new Date(),
        },
        { session }
      );
  }

  static async getById(id, user) {
    const query = { _id: new ObjectId(id) };

    if (user.organization_id) {
      query.organization_id = new ObjectId(user.organization_id);
    } else {
      query.user_id = new ObjectId(user.user_id);
    }

    return getDB().collection(COLLECTION).findOne(query);
  }

  static async getById(id, user) {
    const query = { _id: new ObjectId(id) };

    if (user.organization_id) {
      query.organization_id = new ObjectId(user.organization_id);
    } else {
      query.user_id = new ObjectId(user.user_id);
    }

    return getDB().collection(COLLECTION).findOne(query);
  }

  static async getTenantSummaryByUser(user) {
    const matchQuery = {};

    if (user.organization_id) {
      matchQuery.organization_id = new ObjectId(user.organization_id);
    } else {
      matchQuery.user_id = new ObjectId(user.user_id);
    }

    return getDB()
      .collection(COLLECTION)
      .aggregate([
        { $match: matchQuery },
        {
          $lookup: {
            from: "leases",
            localField: "_id",
            foreignField: "tenant_id",
            as: "leases",
          },
        },
        {
          $unwind: { path: "$leases", preserveNullAndEmptyArrays: true },
        },
        {
          $lookup: {
            from: "units",
            localField: "leases.unit_id",
            foreignField: "_id",
            as: "unit",
          },
        },
        {
          $unwind: { path: "$unit", preserveNullAndEmptyArrays: true },
        },
        {
          $group: {
            _id: "$_id",
            tenant_name: { $first: "$tenant_name" },
            total_units: {
              $sum: { $cond: [{ $ifNull: ["$unit._id", false] }, 1, 0] },
            },
            monthly_rent: {
              $sum: { $ifNull: ["$leases.monthly_rent", 0] }, // use lease.monthly_rent (current period)
            },
          },
        },
        { $sort: { tenant_name: 1 } },
      ])
      .toArray();
  }
}

module.exports = TenantModel;
