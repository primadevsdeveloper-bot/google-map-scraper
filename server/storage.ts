import { 
  type ScrapingJob, 
  type InsertScrapingJob,
  type BusinessResult,
  type InsertBusinessResult,
  type ContactEnrichment,
  type InsertContactEnrichment,
  type LeadsEnrichment,
  type InsertLeadsEnrichment,
  JobStatuses,
  scrapingJobs,
  businessResults,
  contactEnrichment,
  leadsEnrichment,
} from "@shared/schema";
import { db } from "./db";
import { eq, desc } from "drizzle-orm";

export interface IStorage {
  // Scraping Jobs
  createScrapingJob(job: InsertScrapingJob): Promise<ScrapingJob>;
  getScrapingJob(id: string): Promise<ScrapingJob | undefined>;
  getAllScrapingJobs(): Promise<ScrapingJob[]>;
  updateScrapingJob(id: string, updates: Partial<ScrapingJob>): Promise<ScrapingJob | undefined>;
  
  // Business Results
  createBusinessResult(result: InsertBusinessResult): Promise<BusinessResult>;
  getBusinessResultsByJobId(jobId: string): Promise<BusinessResult[]>;
  getBusinessResult(id: string): Promise<BusinessResult | undefined>;
  updateBusinessResult(id: string, updates: Partial<BusinessResult>): Promise<BusinessResult | undefined>;
  
  // Contact Enrichment
  createContactEnrichment(enrichment: InsertContactEnrichment): Promise<ContactEnrichment>;
  getContactEnrichmentByBusinessId(businessId: string): Promise<ContactEnrichment | undefined>;
  
  // Leads Enrichment
  createLeadsEnrichment(leads: InsertLeadsEnrichment): Promise<LeadsEnrichment>;
  getLeadsEnrichmentByBusinessId(businessId: string): Promise<LeadsEnrichment[]>;
}

export class DatabaseStorage implements IStorage {
  async createScrapingJob(insertJob: InsertScrapingJob): Promise<ScrapingJob> {
    const [job] = await db
      .insert(scrapingJobs)
      .values(insertJob)
      .returning();
    return job;
  }

  async getScrapingJob(id: string): Promise<ScrapingJob | undefined> {
    const [job] = await db
      .select()
      .from(scrapingJobs)
      .where(eq(scrapingJobs.id, id));
    return job || undefined;
  }

  async getAllScrapingJobs(): Promise<ScrapingJob[]> {
    return await db
      .select()
      .from(scrapingJobs)
      .orderBy(desc(scrapingJobs.createdAt));
  }

  async updateScrapingJob(id: string, updates: Partial<ScrapingJob>): Promise<ScrapingJob | undefined> {
    // Auto-set completedAt when status becomes completed and it's not already set
    if (updates.status === JobStatuses.COMPLETED && !updates.completedAt) {
      updates.completedAt = new Date();
    }
    
    const [updatedJob] = await db
      .update(scrapingJobs)
      .set(updates)
      .where(eq(scrapingJobs.id, id))
      .returning();
    return updatedJob || undefined;
  }

  async createBusinessResult(insertResult: InsertBusinessResult): Promise<BusinessResult> {
    const [result] = await db
      .insert(businessResults)
      .values(insertResult)
      .returning();
    return result;
  }

  async getBusinessResultsByJobId(jobId: string): Promise<BusinessResult[]> {
    return await db
      .select()
      .from(businessResults)
      .where(eq(businessResults.jobId, jobId));
  }

  async getBusinessResult(id: string): Promise<BusinessResult | undefined> {
    const [result] = await db
      .select()
      .from(businessResults)
      .where(eq(businessResults.id, id));
    return result || undefined;
  }

  async updateBusinessResult(id: string, updates: Partial<BusinessResult>): Promise<BusinessResult | undefined> {
    const [updatedResult] = await db
      .update(businessResults)
      .set(updates)
      .where(eq(businessResults.id, id))
      .returning();
    return updatedResult || undefined;
  }

  async createContactEnrichment(insertEnrichment: InsertContactEnrichment): Promise<ContactEnrichment> {
    const [enrichment] = await db
      .insert(contactEnrichment)
      .values(insertEnrichment)
      .returning();
    return enrichment;
  }

  async getContactEnrichmentByBusinessId(businessId: string): Promise<ContactEnrichment | undefined> {
    const [enrichment] = await db
      .select()
      .from(contactEnrichment)
      .where(eq(contactEnrichment.businessId, businessId));
    return enrichment || undefined;
  }

  async createLeadsEnrichment(insertLeads: InsertLeadsEnrichment): Promise<LeadsEnrichment> {
    const [leads] = await db
      .insert(leadsEnrichment)
      .values(insertLeads)
      .returning();
    return leads;
  }

  async getLeadsEnrichmentByBusinessId(businessId: string): Promise<LeadsEnrichment[]> {
    return await db
      .select()
      .from(leadsEnrichment)
      .where(eq(leadsEnrichment.businessId, businessId));
  }
}

export const storage = new DatabaseStorage();
