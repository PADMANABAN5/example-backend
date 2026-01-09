const TenantModel = require("../models/tenant.model");
const LeaseModel = require("../models/lease.model");

class TenantController {
  static async getTenants(req, res) {
    try {
      const data = await TenantModel.getTenantSummaryByUser(req.user);

      return res.json({ data });
    } catch (err) {
      console.error("Get Tenants Summary Error:", err);
      return res.status(500).json({ error: "Failed to fetch tenants" });
    }
  }

  static async getTenantLeases(req, res) {
    try {
      const { tenantId } = req.params;

      // Check if the tenant belongs to the user's organization (or is owned by individual user)
      const tenant = await TenantModel.getById(tenantId, req.user);

      if (!tenant) {
        return res.status(404).json({ error: "Tenant not found" });
      }

      const leases = await LeaseModel.getLeasesByTenant(tenantId, req.user);

      return res.json({
        tenant: tenant.tenant_name,
        leases,
      });
    } catch (err) {
      console.error("Get Tenant Leases Error:", err);
      return res.status(500).json({ error: "Failed to fetch tenant leases" });
    }
  }
}

module.exports = TenantController;
