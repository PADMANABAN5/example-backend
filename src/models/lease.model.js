const { getDB } = require("../config/db");
const { ObjectId } = require("mongodb");

const COLLECTION = "leases";

class LeaseModel {
  // CREATE LEASE
  static create(data, session) {
    return getDB()
      .collection(COLLECTION)
      .insertOne(
        {
          user_id: new ObjectId(data.user_id),
          tenant_id: new ObjectId(data.tenant_id),
          unit_id: new ObjectId(data.unit_id),
          organization_id: data.organization_id
            ? new ObjectId(data.organization_id)
            : null, // Save org if exists
          start_date: data.start_date || null,
          end_date: data.end_date || null,
          monthly_rent: data.monthly_rent || null,
          rentable_area: data.rentable_area || null,
          created_at: new Date(),
        },
        { session }
      );
  }

  // UPDATE LEASE BASIC INFO
  static async update(lease_id, updateData) {
    const allowedFields = [
      "start_date",
      "end_date",
      "monthly_rent",
      "rentable_area",
    ];
    const filteredUpdate = {};
    allowedFields.forEach((key) => {
      if (updateData[key] !== undefined) {
        filteredUpdate[key] = updateData[key];
      }
    });

    return getDB()
      .collection(COLLECTION)
      .updateOne({ _id: new ObjectId(lease_id) }, { $set: filteredUpdate });
  }

  // GET COMPLETE LEASE VIEW
  static async getByIdFull(lease_id, user) {
    const matchQuery = { _id: new ObjectId(lease_id) };

    if (user.organization_id) {
      matchQuery.organization_id = new ObjectId(user.organization_id);
    } else {
      matchQuery.user_id = new ObjectId(user.user_id);
    }

    const pipeline = [
      { $match: matchQuery },
      {
        $lookup: {
          from: "tenants",
          localField: "tenant_id",
          foreignField: "_id",
          as: "tenant",
        },
      },
      { $unwind: "$tenant" },
      {
        $lookup: {
          from: "units",
          localField: "unit_id",
          foreignField: "_id",
          as: "unit",
        },
      },
      { $unwind: "$unit" },
      {
        $lookup: {
          from: "properties",
          localField: "unit.property_id",
          foreignField: "_id",
          as: "property",
        },
      },
      { $unwind: "$property" },
      {
        $lookup: {
          from: "lease_documents",
          localField: "_id",
          foreignField: "lease_id",
          as: "documents",
        },
      },
      {
        $lookup: {
          from: "lease_details",
          localField: "_id",
          foreignField: "lease_id",
          as: "lease_details",
        },
      },
      {
        $addFields: {
          lease_details: { $arrayElemAt: ["$lease_details", 0] },
        },
      },
    ];
    console.log("Match query:", matchQuery);
    const result = await getDB()
      .collection(COLLECTION)
      .aggregate(pipeline)
      .toArray();
    console.log("Found documents:", result.length);
    return result[0] || null;
  }

  // UPSERT LEASE DETAILS
  static upsertLeaseDetails(lease_id, user, details) {
    const query = { lease_id: new ObjectId(lease_id) };

    if (user.organization_id) {
      query.organization_id = new ObjectId(user.organization_id);
    } else {
      query.user_id = new ObjectId(user.user_id);
    }

    return getDB()
      .collection("lease_details")
      .updateOne(
        query,
        {
          $set: { details, updated_at: new Date() },
          $setOnInsert: { created_at: new Date() },
        },
        { upsert: true }
      );
  }

  // GET ALL LEASES FOR A TENANT
  static async getLeasesByTenant(tenant_id, user) {
    const matchQuery = { tenant_id: new ObjectId(tenant_id) };

    if (user.organization_id) {
      matchQuery.organization_id = new ObjectId(user.organization_id);
    } else {
      matchQuery.user_id = new ObjectId(user.user_id);
    }

    const pipeline = [
      { $match: matchQuery },
      {
        $lookup: {
          from: "units",
          localField: "unit_id",
          foreignField: "_id",
          as: "unit",
        },
      },
      { $unwind: "$unit" },
      {
        $lookup: {
          from: "properties",
          localField: "unit.property_id",
          foreignField: "_id",
          as: "property",
        },
      },
      { $unwind: "$property" },
      {
        $project: {
          _id: 1,
          start_date: 1,
          end_date: 1,
          unit_number: "$unit.unit_number",
          square_ft: "$rentable_area",
          monthly_rent: "$monthly_rent",
          property_name: "$property.property_name",
          address: "$property.address",
        },
      },
    ];

    return getDB().collection(COLLECTION).aggregate(pipeline).toArray();
  }

  // UPDATE CURRENT LEASE PERIODS FOR ALL LEASES OF A USER
  static async updateCurrentPeriodsForUser(user) {
    const findQuery = {};

    if (user.organization_id) {
      findQuery.organization_id = new ObjectId(user.organization_id);
    } else {
      findQuery.user_id = new ObjectId(user.user_id);
    }

    const leases = await getDB()
      .collection(COLLECTION)
      .find(findQuery)
      .toArray();

    const currentDate = new Date();

    for (const lease of leases) {
      try {
        // Get latest lease_details (scoped to same org/user)
        const leaseDetailQuery = { lease_id: lease._id };

        if (user.organization_id) {
          leaseDetailQuery.organization_id = new ObjectId(user.organization_id);
        } else {
          leaseDetailQuery.user_id = new ObjectId(user.user_id);
        }

        const leaseDetail = await getDB()
          .collection("lease_details")
          .findOne(leaseDetailQuery, { sort: { version: -1 } });

        // No details: clear fields
        if (!leaseDetail) {
          await this.update(lease._id.toString(), {
            start_date: null,
            end_date: null,
            monthly_rent: null,
            rentable_area: null,
          });
          continue;
        }

        const baseRentSchedules =
          leaseDetail.details?.["charge-schedules"]?.chargeSchedules
            ?.baseRent || [];

        // No schedules: clear fields
        if (
          !Array.isArray(baseRentSchedules) ||
          baseRentSchedules.length === 0
        ) {
          await this.update(lease._id.toString(), {
            start_date: null,
            end_date: null,
            monthly_rent: null,
            rentable_area: null,
          });
          continue;
        }

        let matchedPeriod = null;

        for (const schedule of baseRentSchedules) {
          const dateFromStr = schedule.dateFrom?.value?.trim();
          const dateToStr = schedule.dateTo?.value?.trim();

          // Both dates must exist and be non-empty
          if (!dateFromStr || !dateToStr) continue;

          const dateFrom = new Date(dateFromStr);
          const dateTo = new Date(dateToStr);

          // Both must be valid dates
          if (isNaN(dateFrom.getTime()) || isNaN(dateTo.getTime())) continue;

          // Current date must fall within the range (inclusive)
          if (currentDate >= dateFrom && currentDate <= dateTo) {
            matchedPeriod = {
              start_date: dateFrom,
              end_date: dateTo,
              monthlyAmount: schedule.monthlyAmount?.value || "",
              areaRentable: schedule.areaRentable?.value || "",
            };
            break;
          }
        }

        if (matchedPeriod) {
          // Parse numeric values safely
          const monthlyRent =
            parseFloat(matchedPeriod.monthlyAmount.replace(/[^0-9.-]+/g, "")) ||
            null;

          const rentableArea =
            parseFloat(matchedPeriod.areaRentable.replace(/[^0-9.]+/g, "")) ||
            null;

          await this.update(lease._id.toString(), {
            start_date: matchedPeriod.start_date,
            end_date: matchedPeriod.end_date,
            monthly_rent: monthlyRent,
            rentable_area: rentableArea,
          });
        } else {
          // No valid matching period: clear fields
          await this.update(lease._id.toString(), {
            start_date: null,
            end_date: null,
            monthly_rent: null,
            rentable_area: null,
          });
        }
      } catch (err) {
        console.error(`Error processing lease ${lease._id}:`, err);
        // Skip this lease, continue with others
      }
    }
  }
}

module.exports = LeaseModel;
