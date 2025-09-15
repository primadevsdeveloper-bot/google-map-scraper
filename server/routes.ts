import type { Express } from "express";
import { createServer, type Server } from "http";
import { storage } from "./storage";
import { insertScrapingJobSchema, JobStatuses, type ExportFormat } from "@shared/schema";
import { GoogleMapsScraper } from "./services/scraper";
import { ContactEnrichmentService, LeadsEnrichmentService } from "./services/enrichment";
import { z } from "zod";

export async function registerRoutes(app: Express): Promise<Server> {
  const scraper = new GoogleMapsScraper();

  // Get all scraping jobs
  app.get("/api/jobs", async (req, res) => {
    try {
      const jobs = await storage.getAllScrapingJobs();
      res.json(jobs);
    } catch (error) {
      res.status(500).json({ message: "Failed to fetch jobs" });
    }
  });

  // Get specific job
  app.get("/api/jobs/:id", async (req, res) => {
    try {
      const job = await storage.getScrapingJob(req.params.id);
      if (!job) {
        return res.status(404).json({ message: "Job not found" });
      }
      res.json(job);
    } catch (error) {
      res.status(500).json({ message: "Failed to fetch job" });
    }
  });

  // Create new scraping job
  app.post("/api/jobs", async (req, res) => {
    try {
      const jobData = insertScrapingJobSchema.parse(req.body);
      const job = await storage.createScrapingJob(jobData);
      
      // Start scraping process asynchronously
      startScrapingProcess(job.id).catch(console.error);
      
      res.status(201).json(job);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: "Invalid job data", errors: error.errors });
      }
      res.status(500).json({ message: "Failed to create job" });
    }
  });

  // Get results for a specific job
  app.get("/api/jobs/:id/results", async (req, res) => {
    try {
      const results = await storage.getBusinessResultsByJobId(req.params.id);
      res.json(results);
    } catch (error) {
      res.status(500).json({ message: "Failed to fetch results" });
    }
  });

  // Get enriched data for a business
  app.get("/api/businesses/:id/enrichment", async (req, res) => {
    try {
      const contactData = await storage.getContactEnrichmentByBusinessId(req.params.id);
      const leadsData = await storage.getLeadsEnrichmentByBusinessId(req.params.id);
      
      res.json({
        contact: contactData,
        leads: leadsData,
      });
    } catch (error) {
      res.status(500).json({ message: "Failed to fetch enrichment data" });
    }
  });

  // Export job results
  app.get("/api/jobs/:id/export", async (req, res) => {
    try {
      const format = req.query.format as ExportFormat;
      const results = await storage.getBusinessResultsByJobId(req.params.id);
      
      if (results.length === 0) {
        return res.status(404).json({ message: "No results found for this job" });
      }

      switch (format) {
        case "json":
          res.setHeader('Content-Type', 'application/json');
          res.setHeader('Content-Disposition', `attachment; filename="results_${req.params.id}.json"`);
          res.json(results);
          break;
          
        case "csv":
          const csv = convertToCSV(results);
          res.setHeader('Content-Type', 'text/csv');
          res.setHeader('Content-Disposition', `attachment; filename="results_${req.params.id}.csv"`);
          res.send(csv);
          break;
          
        default:
          res.status(400).json({ message: "Invalid export format" });
      }
    } catch (error) {
      res.status(500).json({ message: "Failed to export results" });
    }
  });

  // Cancel a job
  app.post("/api/jobs/:id/cancel", async (req, res) => {
    try {
      const job = await storage.updateScrapingJob(req.params.id, {
        status: JobStatuses.CANCELLED
      });
      
      if (!job) {
        return res.status(404).json({ message: "Job not found" });
      }
      
      res.json(job);
    } catch (error) {
      res.status(500).json({ message: "Failed to cancel job" });
    }
  });

  async function startScrapingProcess(jobId: string) {
    const job = await storage.getScrapingJob(jobId);
    if (!job) return;

    try {
      // Update job status to running
      await storage.updateScrapingJob(jobId, {
        status: JobStatuses.RUNNING,
        progress: 0
      });

      // Initialize scraper
      await scraper.initialize();

      const contactEnrichment = new ContactEnrichmentService(scraper.getBrowser());
      const leadsEnrichment = new LeadsEnrichmentService();

      // Start scraping
      const searchMethod = job.customGeolocation ? 'customGeolocation' : (job.searchMethod as 'search_location' | 'direct_urls' | 'place_ids' | 'coordinates') || 'search_location';

      const results = await scraper.scrapeBusinesses({
        searchMethod,
        searchTerms: job.searchTerms,
        location: job.location || undefined,
        customGeolocation: job.customGeolocation,
        categories: job.categories || [],
        maxResults: job.maxResults || 1000,
        searchRadius: job.searchRadius || 10,
        enableReviews: job.enableReviews ?? false,
        enableImages: job.enableImages ?? false,
        enableContactEnrichment: job.enableContactEnrichment ?? false,
        enableLeadsEnrichment: job.enableLeadsEnrichment ?? false,
        enablePersonalData: false,
        includeNearbyPlaces: job.includeNearbyPlaces ?? true,
        includePeopleAlsoSearch: job.includePeopleAlsoSearch ?? true,
        includeOpeningHours: job.includeOpeningHours ?? true,
        includePopularTimes: job.includePopularTimes ?? false,
        maxReviews: job.maxReviews ?? 50,
        reviewsSort: (job.reviewsSort as 'newest' | 'oldest' | 'highest' | 'lowest' | 'most_relevant') ?? 'most_relevant',
        language: job.language ?? 'en',
        countryCode: job.countryCode ?? 'US',
      }, async (progress) => {
        // Update progress
        await storage.updateScrapingJob(jobId, {
          progress: Math.round((progress.current / progress.total) * 100)
        });
      });

      // Save results to storage
      const businessResults = [];
      for (const result of results) {
        const businessResult = await storage.createBusinessResult({
          ...result,
          jobId
        });
        businessResults.push(businessResult);

        // Get detailed information for each business
        if (result.placeId) {
          try {
            const details = await scraper.getBusinessDetails(result.placeId, {
              searchMethod: (job.searchMethod as 'search_location' | 'direct_urls' | 'place_ids' | 'coordinates') || 'search_location',
              searchTerms: job.searchTerms,
              enableReviews: job.enableReviews ?? true,
              enableImages: job.enableImages ?? true,
              includePeopleAlsoSearch: job.includePeopleAlsoSearch ?? true,
              includeNearbyPlaces: job.includeNearbyPlaces ?? true,
              includeOpeningHours: job.includeOpeningHours ?? true,
              includePopularTimes: job.includePopularTimes ?? false,
              maxReviews: job.maxReviews ?? 50,
              reviewsSort: (job.reviewsSort as 'newest' | 'oldest' | 'highest' | 'lowest' | 'most_relevant') ?? 'most_relevant',
              language: job.language ?? 'en',
              countryCode: job.countryCode ?? 'US'
            });
            
            // Merge the details with the business result and update in storage
            if (details && Object.keys(details).length > 0) {
              await storage.updateBusinessResult(businessResult.id, details);
            }
            
            await storage.updateScrapingJob(jobId, {
              progress: Math.round(((businessResults.length) / results.length) * 100)
            });
          } catch (error) {
            console.error(`Error getting business details for place ID ${result.placeId}:`, error);
            // Continue processing other businesses even if one fails
          }
        }

        // Enrich contact data if enabled
        if (job.enableContactEnrichment && businessResult.website) {
          try {
            const contactData = await contactEnrichment.enrichContactDetails(
              businessResult.title,
              businessResult.website
            );
            await storage.createContactEnrichment({
              ...contactData,
              businessId: businessResult.id
            });
          } catch (error) {
            console.error('Error enriching contact data:', error);
          }
        }

        // Enrich leads data if enabled
        if (job.enableLeadsEnrichment) {
          try {
            const leadsData = await leadsEnrichment.enrichBusinessLeads(
              businessResult.title,
              businessResult.website || undefined
            );
            for (const lead of leadsData) {
              await storage.createLeadsEnrichment({
                ...lead,
                businessId: businessResult.id
              });
            }
          } catch (error) {
            console.error('Error enriching leads data:', error);
          }
        }
      }

      // Update job as completed
      await storage.updateScrapingJob(jobId, {
        status: JobStatuses.COMPLETED,
        progress: 100,
        totalFound: businessResults.length
      });

    } catch (error) {
      console.error('Scraping error:', error);
      await storage.updateScrapingJob(jobId, {
        status: JobStatuses.FAILED,
        errorMessage: error instanceof Error ? error.message : 'Unknown error'
      });
    } finally {
      await scraper.close();
    }
  }

  function convertToCSV(data: any[]): string {
    if (data.length === 0) return '';
    
    const headers = Object.keys(data[0]);
    const csvContent = [
      headers.join(','),
      ...data.map(row => 
        headers.map(header => {
          const value = row[header];
          if (value === null || value === undefined) return '';
          if (typeof value === 'object') return `"${JSON.stringify(value).replace(/"/g, '""')}"`;
          return `"${String(value).replace(/"/g, '""')}"`;
        }).join(',')
      )
    ];
    
    return csvContent.join('\n');
  }

  const httpServer = createServer(app);
  return httpServer;
}
