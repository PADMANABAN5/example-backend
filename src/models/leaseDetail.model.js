const { getDB } = require("../config/db");
const { ObjectId } = require("mongodb");

const COLLECTION = "lease_details";

class LeaseDetailModel {
  static create(data, session) {
    return getDB()
      .collection(COLLECTION)
      .insertOne(
        {
          user_id: new ObjectId(data.user_id),
          lease_id: new ObjectId(data.lease_id),
          details: data.details,
          organization_id: data.organization_id
            ? new ObjectId(data.organization_id)
            : null, // organization scoping
          created_at: new Date(),
          updated_at: new Date(),
        },
        { session }
      );
  }

  static getByLeaseId(lease_id, user) {
    const query = { lease_id: new ObjectId(lease_id) };

    if (user.organization_id) {
      query.organization_id = new ObjectId(user.organization_id);
    } else {
      query.user_id = new ObjectId(user.user_id);
    }

    return getDB().collection(COLLECTION).findOne(query);
  }

  static updateByLeaseId(lease_id, user, details, session) {
    const query = { lease_id: new ObjectId(lease_id) };

    if (user.organization_id) {
      query.organization_id = new ObjectId(user.organization_id);
    } else {
      query.user_id = new ObjectId(user.user_id);
    }

    return getDB()
      .collection(COLLECTION)
      .updateOne(
        query,
        {
          $set: {
            details,
            updated_at: new Date(),
          },
        },
        { session }
      );
  }

  static deleteByLeaseId(lease_id, user, session) {
    const query = { lease_id: new ObjectId(lease_id) };

    if (user.organization_id) {
      query.organization_id = new ObjectId(user.organization_id);
    } else {
      query.user_id = new ObjectId(user.user_id);
    }

    return getDB().collection(COLLECTION).deleteOne(query, { session });
  }

  static getActive(lease_id, user) {
    const query = {
      lease_id: new ObjectId(lease_id),
      is_active: true,
    };

    if (user.organization_id) {
      query.organization_id = new ObjectId(user.organization_id);
    } else {
      query.user_id = new ObjectId(user.user_id);
    }

    return getDB().collection(COLLECTION).findOne(query);
  }

  static async getLatestVersion(lease_id, user) {
    const query = { lease_id: new ObjectId(lease_id) };

    if (user.organization_id) {
      query.organization_id = new ObjectId(user.organization_id);
    } else {
      query.user_id = new ObjectId(user.user_id);
    }

    const docs = await getDB()
      .collection(COLLECTION)
      .find(query)
      .sort({ version: -1 })
      .limit(1)
      .toArray();

    return docs[0] || null;
  }

  static async createVersion(data, session) {
    return getDB()
      .collection(COLLECTION)
      .insertOne(
        {
          user_id: new ObjectId(data.user_id),
          lease_id: new ObjectId(data.lease_id),
          source_document_id: new ObjectId(data.source_document_id),
          version: data.version,
          details: data.details,
          is_active: data.is_active ?? true,
          organization_id: data.organization_id
            ? new ObjectId(data.organization_id)
            : null,
          created_at: new Date(),
        },
        { session }
      );
  }

  static getByDocumentId(lease_id, document_id, user) {
    const query = {
      lease_id: new ObjectId(lease_id),
      source_document_id: new ObjectId(document_id),
    };

    if (user.organization_id) {
      query.organization_id = new ObjectId(user.organization_id);
    } else {
      query.user_id = new ObjectId(user.user_id);
    }

    return getDB().collection(COLLECTION).findOne(query);
  }

  static async getVersionTimeline(lease_id, user) {
    const matchQuery = { lease_id: new ObjectId(lease_id) };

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
            from: "lease_documents",
            localField: "source_document_id",
            foreignField: "_id",
            as: "document",
          },
        },
        { $unwind: "$document" },
        {
          $project: {
            _id: 0,
            version: 1,
            is_active: 1,
            created_at: 1,
            document_id: "$document._id",
            document_name: "$document.document_name",
            document_type: "$document.document_type",
          },
        },
        { $sort: { version: -1 } },
      ])
      .toArray();
  }

  static async getByLeaseIdAndVersion(lease_id, user, version) {
    const query = {
      lease_id: new ObjectId(lease_id),
      version: version,
    };

    if (user.organization_id) {
      query.organization_id = new ObjectId(user.organization_id);
    } else {
      query.user_id = new ObjectId(user.user_id);
    }

    return getDB().collection(COLLECTION).findOne(query);
  }

  static async updateVersion(lease_id, user, version, details) {
    const query = {
      lease_id: new ObjectId(lease_id),
      version: version,
    };

    if (user.organization_id) {
      query.organization_id = new ObjectId(user.organization_id);
    } else {
      query.user_id = new ObjectId(user.user_id);
    }

    return getDB()
      .collection(COLLECTION)
      .updateOne(query, {
        $set: {
          details,
          updated_at: new Date(),
        },
      });
  }

  static deactivateActive(lease_id, user, session) {
    const query = {
      lease_id: new ObjectId(lease_id),
      is_active: true,
    };

    if (user.organization_id) {
      query.organization_id = new ObjectId(user.organization_id);
    } else {
      query.user_id = new ObjectId(user.user_id);
    }

    return getDB()
      .collection(COLLECTION)
      .updateMany(query, { $set: { is_active: false } }, { session });
  }
}

module.exports = LeaseDetailModel;
