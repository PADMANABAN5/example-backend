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
  static async getByIdFull(lease_id, user_id) {
    const pipeline = [
      {
        $match: {
          _id: new ObjectId(lease_id),
          user_id: new ObjectId(user_id),
        },
      },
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

    const result = await getDB()
      .collection(COLLECTION)
      .aggregate(pipeline)
      .toArray();

    return result[0] || null;
  }

  // UPSERT LEASE DETAILS
  static upsertLeaseDetails(lease_id, user_id, details) {
    return getDB()
      .collection("lease_details")
      .updateOne(
        {
          lease_id: new ObjectId(lease_id),
          user_id: new ObjectId(user_id),
        },
        {
          $set: {
            details,
            updated_at: new Date(),
          },
          $setOnInsert: {
            created_at: new Date(),
          },
        },
        { upsert: true }
      );
  }

  // GET ALL LEASES FOR A TENANT
  static async getLeasesByTenant(tenant_id, user_id) {
    const pipeline = [
      {
        $match: {
          tenant_id: new ObjectId(tenant_id),
          user_id: new ObjectId(user_id),
        },
      },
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
          square_ft: "$unit.square_ft",
          monthly_rent: "$unit.monthly_rent",
          property_name: "$property.property_name",
          address: "$property.address",
        },
      },
    ];

    return getDB().collection("leases").aggregate(pipeline).toArray();
  }

  // UPDATE CURRENT LEASE PERIODS FOR ALL LEASES OF A USER
  static async updateCurrentPeriodsForUser(user_id) {
    const leases = await getDB()
      .collection(COLLECTION)
      .find({ user_id: new ObjectId(user_id) })
      .toArray();

    const currentDate = new Date();

    for (const lease of leases) {
      try {
        // Get latest lease_details by highest version
        const leaseDetail = await getDB()
          .collection("lease_details")
          .findOne({ lease_id: lease._id }, { sort: { version: -1 } });

        // If no lease_details: clear fields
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

        // If no baseRent array → clear fields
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

          // Skip if either date is missing or empty
          if (!dateFromStr || !dateToStr) {
            continue;
          }

          const dateFrom = DateTime.fromISO(dateFromStr);
          const dateTo = DateTime.fromISO(dateToStr);

          // Skip if either date is invalid
          if (!dateFrom.isValid || !dateTo.isValid) {
            continue;
          }

          const jsDateFrom = dateFrom.toJSDate();
          const jsDateTo = dateTo.toJSDate();

          // Check if current date falls within the range (inclusive)
          if (currentDate >= jsDateFrom && currentDate <= jsDateTo) {
            matchedPeriod = {
              start_date: jsDateFrom,
              end_date: jsDateTo,
              monthlyAmount: schedule.monthlyAmount?.value || "",
              areaRentable: schedule.areaRentable?.value || "",
            };
            break; // Use first matching period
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
          // No valid matching period: clear all fields
          await this.update(lease._id.toString(), {
            start_date: null,
            end_date: null,
            monthly_rent: null,
            rentable_area: null,
          });
        }
      } catch (err) {
        console.error(`Error processing lease ${lease._id}:`, err);
        // On error, optionally clear fields or skip — here we skip to avoid data loss
      }
    }
  }
}

module.exports = LeaseModel;
