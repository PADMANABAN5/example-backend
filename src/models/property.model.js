const { getDB } = require("../config/db");
const { ObjectId } = require("mongodb");

const COLLECTION = "properties";
class PropertyModel {
  static create(data, session) {
    return getDB()
      .collection(COLLECTION)
      .insertOne(
        {
          user_id: new ObjectId(data.user_id),
          organization_id: data.organization_id
            ? new ObjectId(data.organization_id)
            : null, // Save org if exists
          property_name: data.property_name,
          address: data.address || null,
          created_at: new Date(),
        },
        { session }
      );
  }

  // GET ALL PROPERTIES FOR USER/ORG
  static getByUser(user) {
    const query = {};

    if (user.organization_id) {
      query.organization_id = new ObjectId(user.organization_id);
    } else {
      query.user_id = new ObjectId(user.user_id);
    }

    return getDB()
      .collection(COLLECTION)
      .find(query)
      .sort({ created_at: -1 })
      .toArray();
  }

  static getById(property_id, user) {
    const query = { _id: new ObjectId(property_id) };

    if (user.organization_id) {
      query.organization_id = new ObjectId(user.organization_id);
    } else {
      query.user_id = new ObjectId(user.user_id);
    }

    return getDB().collection(COLLECTION).findOne(query);
  }
}

module.exports = PropertyModel;
