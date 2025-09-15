import axios from 'axios';
import * as cheerio from 'cheerio';
import { InsertContactEnrichment, InsertLeadsEnrichment } from '@shared/schema';

export class ContactEnrichmentService {
  private readonly socialPlatforms = {
    instagram: ['instagram.com/', 'ig.me/', 'instagr.am/'],
    facebook: ['facebook.com/', 'fb.com/', 'fb.me/', 'm.facebook.com/'],
    linkedin: ['linkedin.com/', 'lnkd.in/'],
    youtube: ['youtube.com/', 'youtu.be/', 'm.youtube.com/'],
    tiktok: ['tiktok.com/', 'vm.tiktok.com/', 'tiktok.app/'],
    twitter: ['twitter.com/', 'x.com/', 't.co/', 'mobile.twitter.com/'],
    pinterest: ['pinterest.com/', 'pin.it/', 'pinterest.co.uk/'],
  };

  async enrichContactDetails(businessName: string, website: string, businessAddress?: string): Promise<InsertContactEnrichment> {
    const enrichment: InsertContactEnrichment = {
      businessId: '', // Will be set by caller
      title: businessName,
      instagrams: [],
      facebooks: [],
      linkedIns: [],
      youtubes: [],
      tiktoks: [],
      twitters: [],
      pinterests: [],
      emails: [],
      additionalPhones: [],
    };

    try {
      // Primary website scraping
      if (website) {
        const websiteResults = await this.extractFromWebsite(website);
        this.mergeResults(enrichment, websiteResults);
      }

      // Enhanced social media discovery using business name
      const socialResults = await this.discoverSocialProfiles(businessName, businessAddress);
      this.mergeResults(enrichment, socialResults);

      // Validate and clean up extracted data
      this.validateAndCleanData(enrichment);

    } catch (error) {
      console.error('Error enriching contact details:', error);
    }

    return enrichment;
  }

  private async extractFromWebsite(website: string): Promise<Partial<InsertContactEnrichment>> {
    try {
      // Generate multiple URLs to scrape including contact pages
      const urlsToScrape = this.generateUrlsToScrape(website);
      
      // Scrape all URLs in parallel with rate limiting
      const extractionPromises = urlsToScrape.map(async (url, index) => {
        // Add staggered delay to avoid overwhelming the server
        await this.delay(index * 200);
        return this.extractFromSinglePage(url);
      });

      const results = await Promise.allSettled(extractionPromises);
      
      // Combine results from all pages
      const combinedResults: Partial<InsertContactEnrichment> = {
        instagrams: [],
        facebooks: [],
        linkedIns: [],
        youtubes: [],
        tiktoks: [],
        twitters: [],
        pinterests: [],
        emails: [],
        additionalPhones: [],
      };

      results.forEach(result => {
        if (result.status === 'fulfilled' && result.value) {
          this.mergeResults(combinedResults as InsertContactEnrichment, result.value);
        }
      });

      return combinedResults;
    } catch (error) {
      console.error('Error extracting from website:', error);
      return {};
    }
  }

  private async discoverSocialProfiles(businessName: string, businessAddress?: string): Promise<Partial<InsertContactEnrichment>> {
    // This would integrate with social media APIs or search services
    // For now, we implement a comprehensive search simulation
    const results: Partial<InsertContactEnrichment> = {
      instagrams: [],
      facebooks: [],
      linkedIns: [],
      youtubes: [],
      tiktoks: [],
      twitters: [],
      pinterests: [],
    };

    try {
      // Simulate enhanced social media profile discovery
      // In production, this would use APIs like:
      // - Google Custom Search API for social profiles
      // - Social media platform APIs
      // - Third-party enrichment services
      
      const searchQueries = this.generateSocialSearchQueries(businessName, businessAddress);
      
      // For now, return empty arrays as we would need API keys for real implementation
      // But the structure is ready for integration
      
    } catch (error) {
      console.error('Error discovering social profiles:', error);
    }

    return results;
  }

  private generateSocialSearchQueries(businessName: string, businessAddress?: string): string[] {
    const queries = [
      businessName,
      businessName.replace(/\s+/g, '').toLowerCase(), // Remove spaces
      businessName.replace(/[^a-zA-Z0-9\s]/g, ''), // Remove special characters
    ];

    if (businessAddress) {
      const city = businessAddress.split(',')[1]?.trim();
      if (city) {
        queries.push(`${businessName} ${city}`);
      }
    }

    return queries;
  }

  private mergeResults(target: InsertContactEnrichment, source: Partial<InsertContactEnrichment>): void {
    Object.keys(source).forEach(key => {
      const sourceValue = source[key as keyof InsertContactEnrichment];
      const targetValue = target[key as keyof InsertContactEnrichment];
      
      if (Array.isArray(sourceValue) && Array.isArray(targetValue)) {
        // Merge arrays and remove duplicates
        const merged = [...targetValue, ...sourceValue];
        target[key as keyof InsertContactEnrichment] = Array.from(new Set(merged)) as any;
      }
    });
  }

  private validateAndCleanData(enrichment: InsertContactEnrichment): void {
    // Validate and clean emails
    enrichment.emails = Array.from(new Set(enrichment.emails.filter(email => this.isValidEmail(email))));
    
    // Validate and clean phone numbers
    enrichment.additionalPhones = Array.from(new Set(
      enrichment.additionalPhones
        .map(phone => this.cleanPhoneNumber(phone))
        .filter(phone => this.isValidPhoneNumber(phone))
    ));

    // Clean and deduplicate social media URLs
    enrichment.instagrams = Array.from(new Set(enrichment.instagrams.map(url => this.cleanSocialUrl(url, 'instagram'))));
    enrichment.facebooks = Array.from(new Set(enrichment.facebooks.map(url => this.cleanSocialUrl(url, 'facebook'))));
    enrichment.linkedIns = Array.from(new Set(enrichment.linkedIns.map(url => this.cleanSocialUrl(url, 'linkedin'))));
    enrichment.youtubes = Array.from(new Set(enrichment.youtubes.map(url => this.cleanSocialUrl(url, 'youtube'))));
    enrichment.tiktoks = Array.from(new Set(enrichment.tiktoks.map(url => this.cleanSocialUrl(url, 'tiktok'))));
    enrichment.twitters = Array.from(new Set(enrichment.twitters.map(url => this.cleanSocialUrl(url, 'twitter'))));
    enrichment.pinterests = Array.from(new Set(enrichment.pinterests.map(url => this.cleanSocialUrl(url, 'pinterest'))));
  }

  private isValidEmail(email: string): boolean {
    const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
    return emailRegex.test(email) && email.length <= 254; // RFC 5321 limit
  }

  private cleanPhoneNumber(phone: string): string {
    // Remove all non-digit characters except + at the beginning
    return phone.replace(/[^\d+]/g, '').replace(/(?!^)\+/g, '');
  }

  private isValidPhoneNumber(phone: string): boolean {
    // Basic validation for international phone numbers
    const phoneRegex = /^\+?[\d\s\-()]{7,15}$/;
    const digitCount = phone.replace(/\D/g, '').length;
    return phoneRegex.test(phone) && digitCount >= 7 && digitCount <= 15;
  }

  private cleanSocialUrl(url: string, platform: string): string {
    try {
      const urlObj = new URL(url.startsWith('http') ? url : `https://${url}`);
      
      // Remove tracking parameters
      const cleanParams = new URLSearchParams();
      urlObj.searchParams.forEach((value, key) => {
        // Keep essential parameters, remove tracking ones
        if (!['utm_', 'fb_', 'igsh', 'ref', 'campaign'].some(tracker => key.startsWith(tracker))) {
          cleanParams.set(key, value);
        }
      });
      
      urlObj.search = cleanParams.toString();
      
      return urlObj.toString();
    } catch {
      return url; // Return original if URL parsing fails
    }
  }

  private async extractSocialLinksFromWebsite(website: string): Promise<Partial<InsertContactEnrichment>> {
    try {
      const response = await axios.get(website, {
        timeout: 10000,
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
        }
      });

      const $ = cheerio.load(response.data);
      const socialLinks: Partial<InsertContactEnrichment> = {
        instagrams: [],
        facebooks: [],
        linkedIns: [],
        youtubes: [],
        tiktoks: [],
        twitters: [],
        pinterests: [],
      };

      // Extract social media links from href attributes
      $('a[href]').each((_, element) => {
        const href = $(element).attr('href') || '';
        
        if (href.includes('instagram.com/')) {
          socialLinks.instagrams!.push(this.normalizeUrl(href));
        } else if (href.includes('facebook.com/')) {
          socialLinks.facebooks!.push(this.normalizeUrl(href));
        } else if (href.includes('linkedin.com/')) {
          socialLinks.linkedIns!.push(this.normalizeUrl(href));
        } else if (href.includes('youtube.com/') || href.includes('youtu.be/')) {
          socialLinks.youtubes!.push(this.normalizeUrl(href));
        } else if (href.includes('tiktok.com/')) {
          socialLinks.tiktoks!.push(this.normalizeUrl(href));
        } else if (href.includes('twitter.com/') || href.includes('x.com/')) {
          socialLinks.twitters!.push(this.normalizeUrl(href));
        } else if (href.includes('pinterest.com/')) {
          socialLinks.pinterests!.push(this.normalizeUrl(href));
        }
      });

      // Remove duplicates
      Object.keys(socialLinks).forEach(key => {
        const links = socialLinks[key as keyof typeof socialLinks] as string[];
        socialLinks[key as keyof typeof socialLinks] = Array.from(new Set(links)) as any;
      });

      return socialLinks;
    } catch (error) {
      console.error('Error extracting social links:', error);
      return {};
    }
  }

  private async extractStructuredData($: cheerio.CheerioAPI): Promise<Partial<InsertContactEnrichment>> {
    const result: Partial<InsertContactEnrichment> = {
      instagrams: [],
      facebooks: [],
      linkedIns: [],
      youtubes: [],
      tiktoks: [],
      twitters: [],
      pinterests: [],
      emails: [],
      additionalPhones: [],
    };

    try {
      const jsonLdPromises: Promise<void>[] = [];
      
      // Extract JSON-LD structured data
      $('script[type="application/ld+json"]').each((_, element) => {
        try {
          const jsonLd = JSON.parse($(element).html() || '');
          jsonLdPromises.push(this.extractFromJsonLd(jsonLd, result));
        } catch (error) {
          // Ignore malformed JSON-LD
        }
      });

      // Extract OpenGraph data and JSON-LD in parallel
      await Promise.all([
        ...jsonLdPromises,
        this.extractFromOpenGraph($, result)
      ]);

    } catch (error) {
      console.error('Error extracting structured data:', error);
    }

    return result;
  }

  private async extractFromJsonLd(data: any, result: Partial<InsertContactEnrichment>): Promise<void> {
    if (!data) return;

    // Handle arrays of JSON-LD objects
    if (Array.isArray(data)) {
      await Promise.all(data.map(item => this.extractFromJsonLd(item, result)));
      return;
    }

    // Extract sameAs URLs for social profiles
    if (data.sameAs && Array.isArray(data.sameAs)) {
      await Promise.all(data.sameAs.map((url: string) => this.categorizeSocialUrl(url, result)));
    }

    // Extract contact information
    if (data.email) {
      const emails = Array.isArray(data.email) ? data.email : [data.email];
      result.emails = [...(result.emails || []), ...emails];
    }

    if (data.telephone) {
      const phones = Array.isArray(data.telephone) ? data.telephone : [data.telephone];
      result.additionalPhones = [...(result.additionalPhones || []), ...phones];
    }

    // Recursively check nested objects
    const nestedPromises = Object.values(data)
      .filter(value => typeof value === 'object' && value !== null)
      .map(value => this.extractFromJsonLd(value, result));
    
    await Promise.all(nestedPromises);
  }

  private async extractFromOpenGraph($: cheerio.CheerioAPI, result: Partial<InsertContactEnrichment>): Promise<void> {
    // Extract social URLs from OpenGraph meta tags
    const socialMetaTags = [
      'og:see_also',
      'article:author',
      'twitter:creator',
      'fb:page_id'
    ];

    const promises: Promise<void>[] = [];
    
    socialMetaTags.forEach(property => {
      $(`meta[property="${property}"], meta[name="${property}"]`).each((_, element) => {
        const content = $(element).attr('content');
        if (content) {
          promises.push(this.categorizeSocialUrl(content, result));
        }
      });
    });
    
    await Promise.all(promises);
  }

  private async categorizeSocialUrl(url: string, result: Partial<InsertContactEnrichment>): Promise<void> {
    const normalizedUrl = await this.resolveAndNormalizeSocialUrl(url);
    if (!normalizedUrl) return;

    // Use the socialPlatforms object for proper categorization
    for (const [platform, domains] of Object.entries(this.socialPlatforms)) {
      if (domains.some(domain => normalizedUrl.includes(domain))) {
        const platformKey = this.getPlatformArrayKey(platform);
        if (platformKey && result[platformKey]) {
          const canonicalKey = this.getCanonicalProfileKey(normalizedUrl, platform);
          if (canonicalKey && !this.isDuplicateProfile(result[platformKey] as string[], canonicalKey, platform)) {
            (result[platformKey] as string[]).push(normalizedUrl);
          }
        }
        break;
      }
    }
  }

  private getCanonicalProfileKey(url: string, platform: string): string | null {
    try {
      const urlObj = new URL(url);
      const pathname = urlObj.pathname.toLowerCase();
      
      // Extract username/profile identifier based on platform
      switch (platform) {
        case 'instagram':
        case 'twitter':
        case 'tiktok':
          // Format: /username or /username/
          const match = pathname.match(/^\/(\w+)\/?/);
          return match ? `${platform}:${match[1]}` : null;
          
        case 'facebook':
          // Handle various Facebook URL formats
          const fbMatch = pathname.match(/^\/(?:pages\/[^\/]+\/)?(\w+)\/?/) || pathname.match(/\/profile\.php\?id=(\d+)/);
          return fbMatch ? `${platform}:${fbMatch[1]}` : null;
          
        case 'linkedin':
          // Handle LinkedIn company and personal profiles
          const liMatch = pathname.match(/\/(?:company|in)\/([\/\w-]+)\/?/);
          return liMatch ? `${platform}:${liMatch[1]}` : null;
          
        case 'youtube':
          // Handle channel and user URLs
          const ytMatch = pathname.match(/\/(?:channel|user|c)\/([\/\w-]+)\/?/);
          return ytMatch ? `${platform}:${ytMatch[1]}` : null;
          
        case 'pinterest':
          const pMatch = pathname.match(/^\/(\w+)\/?/);
          return pMatch ? `${platform}:${pMatch[1]}` : null;
          
        default:
          return null;
      }
    } catch {
      return null;
    }
  }

  private isDuplicateProfile(existingUrls: string[], canonicalKey: string, platform: string): boolean {
    return existingUrls.some(existingUrl => {
      const existingKey = this.getCanonicalProfileKey(existingUrl, platform);
      return existingKey === canonicalKey;
    });
  }

  private getPlatformArrayKey(platform: string): keyof InsertContactEnrichment | null {
    const mapping: Record<string, keyof InsertContactEnrichment> = {
      instagram: 'instagrams',
      facebook: 'facebooks',
      linkedin: 'linkedIns',
      youtube: 'youtubes',
      tiktok: 'tiktoks',
      twitter: 'twitters',
      pinterest: 'pinterests',
    };
    return mapping[platform] || null;
  }

  private async resolveAndNormalizeSocialUrl(url: string): Promise<string | null> {
    try {
      // Handle relative URLs
      const fullUrl = url.startsWith('http') ? url : `https://${url}`;
      let resolvedUrl = fullUrl;
      
      // Resolve shortlinks
      if (this.isShortlink(fullUrl)) {
        resolvedUrl = await this.resolveShortlink(fullUrl) || fullUrl;
      }
      
      const urlObj = new URL(resolvedUrl);
      
      // Platform canonicalization
      urlObj.hostname = this.canonicalizeHostname(urlObj.hostname);
      
      // Handle special URL formats
      if (urlObj.hostname === 'youtu.be') {
        urlObj.hostname = 'youtube.com';
        urlObj.pathname = `/watch?v=${urlObj.pathname.slice(1)}`;
      }

      // Remove tracking parameters
      const cleanParams = new URLSearchParams();
      urlObj.searchParams.forEach((value, key) => {
        if (!this.isTrackingParameter(key)) {
          cleanParams.set(key, value);
        }
      });
      urlObj.search = cleanParams.toString();

      // Validate URL belongs to social platform
      if (!this.isValidSocialUrl(urlObj.toString())) {
        return null;
      }

      return urlObj.toString();
    } catch {
      return null;
    }
  }

  private isShortlink(url: string): boolean {
    const shortlinkDomains = [
      't.co', 'lnkd.in', 'pin.it', 'fb.me', 'ig.me', 
      'youtu.be', 'bit.ly', 'tinyurl.com', 'goo.gl',
      'ow.ly', 'buff.ly', 'short.link'
    ];
    
    try {
      const urlObj = new URL(url);
      return shortlinkDomains.includes(urlObj.hostname);
    } catch {
      return false;
    }
  }

  private async resolveShortlink(url: string): Promise<string | null> {
    try {
      const response = await axios.head(url, {
        maxRedirects: 0,
        validateStatus: (status) => status >= 200 && status < 400,
        timeout: 5000
      });
      
      // If it's a redirect, get the Location header
      if (response.status >= 300 && response.status < 400) {
        return response.headers.location || null;
      }
      
      return url; // Not a redirect, return original
    } catch (error: any) {
      // Handle redirect responses
      if (error.response && error.response.status >= 300 && error.response.status < 400) {
        return error.response.headers.location || null;
      }
      return null;
    }
  }

  private canonicalizeHostname(hostname: string): string {
    // Remove mobile prefixes
    if (hostname.startsWith('m.')) {
      hostname = hostname.substring(2);
    }
    if (hostname.startsWith('mobile.')) {
      hostname = hostname.substring(7);
    }
    
    // Platform-specific canonicalization
    if (hostname === 'x.com' || hostname === 't.co') {
      return 'twitter.com';
    }
    if (hostname === 'fb.com' || hostname === 'fb.me') {
      return 'facebook.com';
    }
    if (hostname === 'ig.me' || hostname === 'instagr.am') {
      return 'instagram.com';
    }
    if (hostname === 'lnkd.in') {
      return 'linkedin.com';
    }
    if (hostname === 'pin.it') {
      return 'pinterest.com';
    }
    
    return hostname;
  }

  private isTrackingParameter(key: string): boolean {
    const trackingPrefixes = [
      'utm_', 'fb_', 'igsh', 'ref', 'campaign', 'src', 
      'fbclid', 'gclid', '_ga', 'mc_', 'hsCtaTracking'
    ];
    return trackingPrefixes.some(prefix => key.startsWith(prefix));
  }

  private isValidSocialUrl(url: string): boolean {
    try {
      const urlObj = new URL(url);
      
      // Check if hostname matches any social platform
      for (const domains of Object.values(this.socialPlatforms)) {
        if (domains.some(domain => urlObj.hostname.includes(domain.replace('/', '')))) {
          return true;
        }
      }
      
      return false;
    } catch {
      return false;
    }
  }

  private async extractSocialLinksFromPage($: cheerio.CheerioAPI): Promise<Partial<InsertContactEnrichment>> {
    const socialLinks: Partial<InsertContactEnrichment> = {
      instagrams: [],
      facebooks: [],
      linkedIns: [],
      youtubes: [],
      tiktoks: [],
      twitters: [],
      pinterests: [],
    };

    const urlPromises: Promise<void>[] = [];

    // Extract social media links from href attributes
    $('a[href]').each((_, element) => {
      const href = $(element).attr('href') || '';
      urlPromises.push(this.categorizeSocialUrl(href, socialLinks));
    });

    // Extract from data attributes and other sources
    $('[data-social], [data-url], [href*="social"]').each((_, element) => {
      const url = $(element).attr('data-social') || $(element).attr('data-url') || $(element).attr('href');
      if (url) {
        urlPromises.push(this.categorizeSocialUrl(url, socialLinks));
      }
    });

    await Promise.all(urlPromises);
    return socialLinks;
  }

  private async extractContactInfoFromPage($: cheerio.CheerioAPI): Promise<{ emails: string[], phones: string[] }> {
    const emails: string[] = [];
    const phones: string[] = [];

    try {
      const text = $.html();
      
      // Enhanced email extraction with multiple patterns
      const emailPatterns = [
        /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z|a-z]{2,}\b/g, // Standard email
        /[A-Za-z0-9._%+-]+\s*\[?at\]?\s*[A-Za-z0-9.-]+\s*\.\s*[A-Z|a-z]{2,}/g, // Obfuscated emails
      ];

      emailPatterns.forEach(pattern => {
        const matches = text.match(pattern) || [];
        emails.push(...matches.map(email => email.replace(/\s*\[?at\]?\s*/g, '@').replace(/\s*\.\s*/g, '.')));
      });

      // Enhanced international phone extraction
      const phonePatterns = [
        // International formats
        /\+?[1-9]\d{0,3}[-\.\s]?\(?\d{1,4}\)?[-\.\s]?\d{1,4}[-\.\s]?\d{1,9}/g,
        // US format
        /(\+?1?[-\.\s]?)?\(?([0-9]{3})\)?[-\.\s]?([0-9]{3})[-\.\s]?([0-9]{4})/g,
        // European formats
        /\+?[1-9]\d{0,3}[-\.\s]?\d{1,4}[-\.\s]?\d{1,4}[-\.\s]?\d{1,4}/g,
      ];

      phonePatterns.forEach(pattern => {
        const matches = text.match(pattern) || [];
        phones.push(...matches);
      });

      // Extract from structured contact sections
      $('.contact, .footer, .contact-info, [class*="contact"], [class*="phone"], [class*="email"]').each((_, element) => {
        const sectionText = $(element).text();
        
        // Extract emails from contact sections
        const sectionEmails = sectionText.match(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z|a-z]{2,}\b/g) || [];
        emails.push(...sectionEmails);
        
        // Extract phones from contact sections
        const sectionPhones = sectionText.match(/\+?[1-9]\d{0,3}[-\.\s]?\(?\d{1,4}\)?[-\.\s]?\d{1,4}[-\.\s]?\d{1,9}/g) || [];
        phones.push(...sectionPhones);
      });

      return { 
        emails: Array.from(new Set(emails.filter(email => this.isValidEmail(email)))),
        phones: Array.from(new Set(phones.filter(phone => phone.replace(/\D/g, '').length >= 7)))
      };
    } catch (error) {
      console.error('Error extracting contact info:', error);
      return { emails: [], phones: [] };
    }
  }

  private async extractMailtoLinks($: cheerio.CheerioAPI): Promise<string[]> {
    const emails: string[] = [];
    
    $('a[href^="mailto:"]').each((_, element) => {
      const href = $(element).attr('href') || '';
      const email = href.replace('mailto:', '').split('?')[0]; // Remove query parameters
      if (this.isValidEmail(email)) {
        emails.push(email);
      }
    });

    return Array.from(new Set(emails));
  }

  private normalizeUrl(url: string): string {
    // Remove tracking parameters and normalize URLs
    try {
      const urlObj = new URL(url.startsWith('http') ? url : `https://${url}`);
      urlObj.search = ''; // Remove query parameters
      return urlObj.toString();
    } catch {
      return url;
    }
  }

  private generateUrlsToScrape(website: string): string[] {
    const baseUrl = website.replace(/\/+$/, ''); // Remove trailing slashes
    const commonPaths = [
      '', // Main page
      '/contact',
      '/contact-us',
      '/about',
      '/about-us',
      '/team',
      '/footer',
      '/connect',
      '/reach-us',
      '/get-in-touch',
      '/support',
      '/help'
    ];

    return commonPaths.map(path => `${baseUrl}${path}`);
  }

  private async delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  private async extractFromSinglePage(url: string): Promise<Partial<InsertContactEnrichment>> {
    const maxRetries = 2;
    let lastError: any;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        const response = await axios.get(url, {
          timeout: 10000,
          maxRedirects: 5,
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
          },
          validateStatus: (status) => status < 400 // Accept redirects but not 4xx/5xx
        });

        const $ = cheerio.load(response.data);
        
        // Extract structured data, social links, and contact info in parallel
        const [structuredData, socialLinks, contactInfo, mailtoLinks] = await Promise.all([
          this.extractStructuredData($),
          this.extractSocialLinksFromPage($),
          this.extractContactInfoFromPage($),
          this.extractMailtoLinks($)
        ]);

        // Merge results properly
        const result: Partial<InsertContactEnrichment> = {
          instagrams: [...(structuredData.instagrams || []), ...(socialLinks.instagrams || [])],
          facebooks: [...(structuredData.facebooks || []), ...(socialLinks.facebooks || [])],
          linkedIns: [...(structuredData.linkedIns || []), ...(socialLinks.linkedIns || [])],
          youtubes: [...(structuredData.youtubes || []), ...(socialLinks.youtubes || [])],
          tiktoks: [...(structuredData.tiktoks || []), ...(socialLinks.tiktoks || [])],
          twitters: [...(structuredData.twitters || []), ...(socialLinks.twitters || [])],
          pinterests: [...(structuredData.pinterests || []), ...(socialLinks.pinterests || [])],
          emails: [...(structuredData.emails || []), ...(contactInfo.emails || []), ...(mailtoLinks || [])],
          additionalPhones: [...(structuredData.additionalPhones || []), ...(contactInfo.phones || [])],
        };

        return result;
      } catch (error) {
        lastError = error;
        if (attempt < maxRetries) {
          // Wait before retry with exponential backoff
          await this.delay(Math.pow(2, attempt) * 1000);
        }
      }
    }

    // If all retries failed, log error and return empty result
    console.warn(`Failed to extract from ${url} after ${maxRetries + 1} attempts:`, lastError?.message);
    return {};
  }
}

export class LeadsEnrichmentService {
  private apolloApiKey: string;
  private zoomInfoApiKey: string;
  private hunterApiKey: string;
  private linkedinApiKey: string;

  private readonly roleKeywords = {
    ceo: ['ceo', 'chief executive', 'chief executive officer', 'president', 'founder', 'co-founder'],
    cto: ['cto', 'chief technology', 'chief technical', 'vp technology', 'vp engineering'],
    cfo: ['cfo', 'chief financial', 'finance director', 'vp finance'],
    coo: ['coo', 'chief operating', 'operations director', 'vp operations'],
    cmo: ['cmo', 'chief marketing', 'marketing director', 'vp marketing'],
    vp: ['vice president', 'vp', 'senior director', 'executive director'],
    director: ['director', 'head of', 'lead', 'senior manager', 'principal'],
    manager: ['manager', 'supervisor', 'coordinator', 'team lead'],
    sales: ['sales', 'business development', 'account manager', 'sales manager', 'sales director'],
    marketing: ['marketing', 'brand', 'communications', 'pr', 'content', 'digital marketing'],
    engineering: ['engineer', 'developer', 'software', 'technical', 'architect', 'devops'],
    hr: ['human resources', 'hr', 'people', 'talent', 'recruiting', 'recruiter'],
    finance: ['finance', 'accounting', 'controller', 'analyst', 'financial'],
    operations: ['operations', 'ops', 'logistics', 'supply chain', 'procurement'],
  };

  private readonly seniorityLevels = {
    c_suite: ['ceo', 'cto', 'cfo', 'coo', 'cmo', 'chief', 'president'],
    vp: ['vice president', 'vp', 'executive director'],
    director: ['director', 'head of', 'principal'],
    manager: ['manager', 'lead', 'supervisor'],
    senior: ['senior', 'sr', 'lead'],
    individual: ['analyst', 'specialist', 'coordinator', 'associate'],
  };

  constructor() {
    this.apolloApiKey = process.env.APOLLO_API_KEY || '';
    this.zoomInfoApiKey = process.env.ZOOMINFO_API_KEY || '';
    this.hunterApiKey = process.env.HUNTER_API_KEY || '';
    this.linkedinApiKey = process.env.LINKEDIN_API_KEY || '';
  }

  async enrichBusinessLeads(companyName: string, companyWebsite?: string): Promise<InsertLeadsEnrichment[]> {
    const leads: InsertLeadsEnrichment[] = [];

    try {
      console.log(`Starting leads enrichment for: ${companyName}`);

      // Multi-source lead discovery
      const discoveryPromises = [
        this.extractLeadsFromWebsite(companyName, companyWebsite),
        this.extractLinkedInCompanyData(companyName, companyWebsite),
        this.searchExternalAPIs(companyName, companyWebsite),
      ];

      const results = await Promise.allSettled(discoveryPromises);
      
      // Combine results from all sources
      results.forEach(result => {
        if (result.status === 'fulfilled' && Array.isArray(result.value)) {
          leads.push(...result.value);
        }
      });

      // Deduplicate and enhance leads
      const deduplicatedLeads = this.deduplicateLeads(leads);
      const enhancedLeads = await this.enhanceLeadsData(deduplicatedLeads, companyName, companyWebsite);

      console.log(`Found ${enhancedLeads.length} unique leads for ${companyName}`);
      return enhancedLeads;

    } catch (error) {
      console.error('Error enriching business leads:', error);
      return [];
    }
  }

  private async extractLeadsFromWebsite(companyName: string, companyWebsite?: string): Promise<InsertLeadsEnrichment[]> {
    if (!companyWebsite) return [];

    const leads: InsertLeadsEnrichment[] = [];

    try {
      // Generate URLs to scrape for team information
      const teamUrls = this.generateTeamUrls(companyWebsite);
      
      // Scrape team pages in parallel with rate limiting
      const scrapingPromises = teamUrls.map(async (url, index) => {
        await this.delay(index * 300); // Rate limiting
        return this.extractTeamFromPage(url, companyName);
      });

      const results = await Promise.allSettled(scrapingPromises);
      
      results.forEach(result => {
        if (result.status === 'fulfilled' && Array.isArray(result.value)) {
          leads.push(...result.value);
        }
      });

      return leads;
    } catch (error) {
      console.error('Error extracting leads from website:', error);
      return [];
    }
  }

  private generateTeamUrls(website: string): string[] {
    const baseUrl = website.replace(/\/+$/, '');
    return [
      `${baseUrl}/team`,
      `${baseUrl}/about/team`,
      `${baseUrl}/about-us/team`,
      `${baseUrl}/about`,
      `${baseUrl}/about-us`,
      `${baseUrl}/leadership`,
      `${baseUrl}/management`,
      `${baseUrl}/founders`,
      `${baseUrl}/staff`,
      `${baseUrl}/people`,
      `${baseUrl}/our-team`,
      `${baseUrl}/meet-the-team`,
      `${baseUrl}/company/team`,
      `${baseUrl}/company/leadership`,
      `${baseUrl}/who-we-are`,
    ];
  }

  private async extractTeamFromPage(url: string, companyName: string): Promise<InsertLeadsEnrichment[]> {
    const leads: InsertLeadsEnrichment[] = [];

    try {
      const response = await axios.get(url, {
        timeout: 15000,
        maxRedirects: 5,
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
        },
        validateStatus: (status) => status < 400
      });

      const $ = cheerio.load(response.data);
      
      // Extract team members in parallel
      const extractionPromises = [
        this.extractFromStructuredTeamData($, companyName),
        this.extractFromTeamCards($, companyName),
        this.extractFromBioSections($, companyName),
        this.extractFromContactSections($, companyName),
      ];

      const results = await Promise.all(extractionPromises);
      
      results.forEach(result => {
        if (Array.isArray(result)) {
          leads.push(...result);
        }
      });

      return leads;
    } catch (error) {
      console.warn(`Failed to extract team from ${url}:`, error.message);
      return [];
    }
  }

  private async extractFromStructuredTeamData($: cheerio.CheerioAPI, companyName: string): Promise<InsertLeadsEnrichment[]> {
    const leads: InsertLeadsEnrichment[] = [];

    try {
      // Look for JSON-LD structured data for team members
      $('script[type="application/ld+json"]').each((_, element) => {
        try {
          const jsonLd = JSON.parse($(element).html() || '');
          
          if (jsonLd['@type'] === 'Organization' && jsonLd.employee) {
            const employees = Array.isArray(jsonLd.employee) ? jsonLd.employee : [jsonLd.employee];
            
            employees.forEach((employee: any) => {
              if (employee['@type'] === 'Person') {
                const lead = this.createLeadFromStructuredData(employee, companyName);
                if (lead) leads.push(lead);
              }
            });
          }

          // Handle person schema
          if (jsonLd['@type'] === 'Person' && jsonLd.worksFor) {
            const lead = this.createLeadFromStructuredData(jsonLd, companyName);
            if (lead) leads.push(lead);
          }

        } catch (parseError) {
          // Ignore malformed JSON-LD
        }
      });

    } catch (error) {
      console.error('Error extracting structured team data:', error);
    }

    return leads;
  }

  private createLeadFromStructuredData(person: any, companyName: string): InsertLeadsEnrichment | null {
    try {
      const fullName = person.name || `${person.givenName || ''} ${person.familyName || ''}`.trim();
      if (!fullName) return null;

      const nameParts = this.parseFullName(fullName);
      const jobTitle = person.jobTitle || person.hasOccupation?.name || '';
      
      return {
        businessId: '', // Will be set by caller
        personId: this.generatePersonId(fullName, companyName),
        firstName: nameParts.firstName,
        lastName: nameParts.lastName,
        fullName,
        linkedinProfile: person.sameAs?.find((url: string) => url.includes('linkedin.com')) || '',
        email: person.email || '',
        mobileNumber: person.telephone || '',
        headline: person.description || '',
        jobTitle,
        department: this.identifyDepartment(jobTitle),
        industry: this.extractIndustryFromJobTitle(jobTitle),
        seniority: this.identifySeniority(jobTitle),
        city: person.address?.addressLocality || '',
        state: person.address?.addressRegion || '',
        country: person.address?.addressCountry || '',
        photoUrl: person.image || '',
        companyId: this.generateCompanyId(companyName),
        companyName,
        companyWebsite: person.worksFor?.url || '',
        companySize: '',
        companyLinkedin: person.worksFor?.sameAs?.find((url: string) => url.includes('linkedin.com')) || '',
        twitter: person.sameAs?.find((url: string) => url.includes('twitter.com') || url.includes('x.com')) || '',
        companyCity: '',
        companyState: '',
        companyCountry: '',
        companyPhoneNumber: '',
      };
    } catch (error) {
      return null;
    }
  }

  private async extractFromTeamCards($: cheerio.CheerioAPI, companyName: string): Promise<InsertLeadsEnrichment[]> {
    const leads: InsertLeadsEnrichment[] = [];

    try {
      // Common selectors for team member cards
      const teamSelectors = [
        '.team-member',
        '.team-card',
        '.person-card',
        '.employee-card',
        '.staff-member',
        '.leadership-card',
        '.bio-card',
        '[class*="team"]',
        '[class*="member"]',
        '[class*="person"]',
        '[class*="staff"]',
      ];

      const promises: Promise<void>[] = [];

      teamSelectors.forEach(selector => {
        $(selector).each((_, element) => {
          promises.push(this.extractPersonFromCard($, $(element), companyName, leads));
        });
      });

      await Promise.all(promises);

    } catch (error) {
      console.error('Error extracting team cards:', error);
    }

    return leads;
  }

  private async extractPersonFromCard($: cheerio.CheerioAPI, $card: cheerio.Cheerio<cheerio.Element>, companyName: string, leads: InsertLeadsEnrichment[]): Promise<void> {
    try {
      // Extract name from various possible elements
      const nameSelectors = ['h1', 'h2', 'h3', 'h4', '.name', '.title', '.person-name', '[class*="name"]'];
      let fullName = '';
      
      for (const selector of nameSelectors) {
        const nameText = $card.find(selector).first().text().trim();
        if (nameText && nameText.length > 2 && nameText.length < 100) {
          fullName = nameText;
          break;
        }
      }

      if (!fullName) return;

      // Extract job title
      const titleSelectors = ['.title', '.job-title', '.position', '.role', '.designation', '[class*="title"]', '[class*="position"]'];
      let jobTitle = '';
      
      for (const selector of titleSelectors) {
        const titleText = $card.find(selector).first().text().trim();
        if (titleText && titleText !== fullName) {
          jobTitle = titleText;
          break;
        }
      }

      // Extract bio/description
      const bioSelectors = ['.bio', '.description', '.about', 'p', '[class*="bio"]', '[class*="desc"]'];
      let headline = '';
      
      for (const selector of bioSelectors) {
        const bioText = $card.find(selector).first().text().trim();
        if (bioText && bioText.length > 10 && bioText.length < 500) {
          headline = bioText;
          break;
        }
      }

      // Extract contact information
      const email = this.extractEmailFromElement($card);
      const linkedinProfile = this.extractLinkedInFromElement($card);
      const twitter = this.extractTwitterFromElement($card);
      const phoneNumber = this.extractPhoneFromElement($card);

      const nameParts = this.parseFullName(fullName);
      
      const lead: InsertLeadsEnrichment = {
        businessId: '', // Will be set by caller
        personId: this.generatePersonId(fullName, companyName),
        firstName: nameParts.firstName,
        lastName: nameParts.lastName,
        fullName,
        linkedinProfile,
        email,
        mobileNumber: phoneNumber,
        headline,
        jobTitle,
        department: this.identifyDepartment(jobTitle),
        industry: this.extractIndustryFromJobTitle(jobTitle),
        seniority: this.identifySeniority(jobTitle),
        city: '',
        state: '',
        country: '',
        photoUrl: this.extractPhotoFromElement($card),
        companyId: this.generateCompanyId(companyName),
        companyName,
        companyWebsite: '',
        companySize: '',
        companyLinkedin: '',
        twitter,
        companyCity: '',
        companyState: '',
        companyCountry: '',
        companyPhoneNumber: '',
      };

      leads.push(lead);

    } catch (error) {
      console.error('Error extracting person from card:', error);
    }
  }

  private async extractFromBioSections($: cheerio.CheerioAPI, companyName: string): Promise<InsertLeadsEnrichment[]> {
    const leads: InsertLeadsEnrichment[] = [];

    try {
      // Look for biography or about sections that mention team members
      const bioSelectors = ['.about', '.bio', '.biography', '.profile', '[class*="about"]', '[class*="bio"]'];
      
      bioSelectors.forEach(selector => {
        $(selector).each((_, element) => {
          const text = $(element).text();
          const extractedLeads = this.extractLeadsFromText(text, companyName);
          leads.push(...extractedLeads);
        });
      });

    } catch (error) {
      console.error('Error extracting bio sections:', error);
    }

    return leads;
  }

  private async extractFromContactSections($: cheerio.CheerioAPI, companyName: string): Promise<InsertLeadsEnrichment[]> {
    const leads: InsertLeadsEnrichment[] = [];

    try {
      // Extract from contact sections that may list team members
      const contactSelectors = ['.contact', '.contacts', '.team-contact', '[class*="contact"]'];
      
      contactSelectors.forEach(selector => {
        $(selector).each((_, element) => {
          const $contact = $(element);
          
          // Look for structured contact information
          const nameElement = $contact.find('h1, h2, h3, h4, .name, [class*="name"]').first();
          const titleElement = $contact.find('.title, .position, [class*="title"], [class*="position"]').first();
          
          if (nameElement.length && nameElement.text().trim()) {
            const fullName = nameElement.text().trim();
            const jobTitle = titleElement.text().trim();
            
            if (this.isValidPersonName(fullName)) {
              const nameParts = this.parseFullName(fullName);
              
              const lead: InsertLeadsEnrichment = {
                businessId: '', // Will be set by caller
                personId: this.generatePersonId(fullName, companyName),
                firstName: nameParts.firstName,
                lastName: nameParts.lastName,
                fullName,
                linkedinProfile: this.extractLinkedInFromElement($contact),
                email: this.extractEmailFromElement($contact),
                mobileNumber: this.extractPhoneFromElement($contact),
                headline: '',
                jobTitle,
                department: this.identifyDepartment(jobTitle),
                industry: this.extractIndustryFromJobTitle(jobTitle),
                seniority: this.identifySeniority(jobTitle),
                city: '',
                state: '',
                country: '',
                photoUrl: this.extractPhotoFromElement($contact),
                companyId: this.generateCompanyId(companyName),
                companyName,
                companyWebsite: '',
                companySize: '',
                companyLinkedin: '',
                twitter: this.extractTwitterFromElement($contact),
                companyCity: '',
                companyState: '',
                companyCountry: '',
                companyPhoneNumber: '',
              };

              leads.push(lead);
            }
          }
        });
      });

    } catch (error) {
      console.error('Error extracting contact sections:', error);
    }

    return leads;
  }

  private extractLeadsFromText(text: string, companyName: string): InsertLeadsEnrichment[] {
    const leads: InsertLeadsEnrichment[] = [];

    try {
      // Look for patterns like "John Doe, CEO" or "Jane Smith - Marketing Director"
      const patterns = [
        /([A-Z][a-z]+\s+[A-Z][a-z]+),?\s+([A-Z][a-zA-Z\s]+)/g,
        /([A-Z][a-z]+\s+[A-Z][a-z]+)\s*[-–—]\s*([A-Z][a-zA-Z\s]+)/g,
        /([A-Z][a-z]+\s+[A-Z][a-z]+)\s*\|\s*([A-Z][a-zA-Z\s]+)/g,
      ];

      patterns.forEach(pattern => {
        let match;
        while ((match = pattern.exec(text)) !== null) {
          const fullName = match[1].trim();
          const jobTitle = match[2].trim();

          if (this.isValidPersonName(fullName) && this.isValidJobTitle(jobTitle)) {
            const nameParts = this.parseFullName(fullName);
            
            const lead: InsertLeadsEnrichment = {
              businessId: '', // Will be set by caller
              personId: this.generatePersonId(fullName, companyName),
              firstName: nameParts.firstName,
              lastName: nameParts.lastName,
              fullName,
              linkedinProfile: '',
              email: '',
              mobileNumber: '',
              headline: '',
              jobTitle,
              department: this.identifyDepartment(jobTitle),
              industry: this.extractIndustryFromJobTitle(jobTitle),
              seniority: this.identifySeniority(jobTitle),
              city: '',
              state: '',
              country: '',
              photoUrl: '',
              companyId: this.generateCompanyId(companyName),
              companyName,
              companyWebsite: '',
              companySize: '',
              companyLinkedin: '',
              twitter: '',
              companyCity: '',
              companyState: '',
              companyCountry: '',
              companyPhoneNumber: '',
            };

            leads.push(lead);
          }
        }
      });

    } catch (error) {
      console.error('Error extracting leads from text:', error);
    }

    return leads;
  }

  private async extractLinkedInCompanyData(companyName: string, companyWebsite?: string): Promise<InsertLeadsEnrichment[]> {
    const leads: InsertLeadsEnrichment[] = [];

    try {
      // Try to find LinkedIn company page and extract data
      const linkedinUrl = await this.findLinkedInCompanyPage(companyName, companyWebsite);
      
      if (linkedinUrl) {
        const companyData = await this.scrapeLinkedInCompanyPage(linkedinUrl, companyName);
        leads.push(...companyData);
      }

    } catch (error) {
      console.error('Error extracting LinkedIn company data:', error);
    }

    return leads;
  }

  private async findLinkedInCompanyPage(companyName: string, companyWebsite?: string): Promise<string | null> {
    try {
      // First, try to find LinkedIn URL on company website
      if (companyWebsite) {
        const response = await axios.get(companyWebsite, {
          timeout: 10000,
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
          }
        });

        const $ = cheerio.load(response.data);
        
        // Look for LinkedIn links in the page
        const linkedinLink = $('a[href*="linkedin.com/company/"], a[href*="linkedin.com/in/"]').first().attr('href');
        if (linkedinLink && linkedinLink.includes('/company/')) {
          return linkedinLink;
        }
      }

      // Fallback: construct likely LinkedIn URL
      const cleanCompanyName = companyName
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, '')
        .replace(/\s+/g, '-')
        .replace(/^-+|-+$/g, '');

      return `https://www.linkedin.com/company/${cleanCompanyName}`;

    } catch (error) {
      console.error('Error finding LinkedIn company page:', error);
      return null;
    }
  }

  private async scrapeLinkedInCompanyPage(linkedinUrl: string, companyName: string): Promise<InsertLeadsEnrichment[]> {
    const leads: InsertLeadsEnrichment[] = [];

    try {
      // Note: LinkedIn has anti-scraping measures, so this is a basic implementation
      // In production, you would use LinkedIn's official APIs or specialized tools
      
      const response = await axios.get(linkedinUrl, {
        timeout: 15000,
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
          'Accept-Language': 'en-US,en;q=0.5',
          'Accept-Encoding': 'gzip, deflate, br',
          'Connection': 'keep-alive',
        }
      });

      const $ = cheerio.load(response.data);
      
      // Extract basic company information from publicly available data
      const companyInfo = this.extractLinkedInCompanyInfo($);
      
      // Look for employee information in publicly visible sections
      const employees = this.extractLinkedInEmployeeInfo($, companyName, companyInfo);
      leads.push(...employees);

    } catch (error) {
      console.warn('LinkedIn scraping blocked or failed (expected):', error.message);
      // This is expected as LinkedIn blocks most scraping attempts
    }

    return leads;
  }

  private extractLinkedInCompanyInfo($: cheerio.CheerioAPI): any {
    try {
      return {
        industry: $('[data-test-id="about-us-industry"]').text().trim(),
        size: $('[data-test-id="about-us-size"]').text().trim(),
        location: $('[data-test-id="about-us-headquarters"]').text().trim(),
        website: $('[data-test-id="about-us-website"]').attr('href'),
      };
    } catch (error) {
      return {};
    }
  }

  private extractLinkedInEmployeeInfo($: cheerio.CheerioAPI, companyName: string, companyInfo: any): InsertLeadsEnrichment[] {
    const leads: InsertLeadsEnrichment[] = [];

    try {
      // This would extract publicly visible employee information
      // LinkedIn's current structure makes this very limited
      // In practice, you'd use LinkedIn's People Search API or similar services
      
      return leads;
    } catch (error) {
      console.error('Error extracting LinkedIn employee info:', error);
      return [];
    }
  }

  private async searchExternalAPIs(companyName: string, companyWebsite?: string): Promise<InsertLeadsEnrichment[]> {
    const leads: InsertLeadsEnrichment[] = [];

    try {
      // Try external APIs in parallel if API keys are available
      const apiPromises: Promise<InsertLeadsEnrichment[]>[] = [];

      if (this.apolloApiKey) {
        apiPromises.push(this.searchApolloAPI(companyName, companyWebsite));
      }
      
      if (this.zoomInfoApiKey) {
        apiPromises.push(this.searchZoomInfoAPI(companyName, companyWebsite));
      }
      
      if (this.hunterApiKey) {
        apiPromises.push(this.searchHunterAPI(companyName, companyWebsite));
      }

      const results = await Promise.allSettled(apiPromises);
      
      results.forEach(result => {
        if (result.status === 'fulfilled' && Array.isArray(result.value)) {
          leads.push(...result.value);
        }
      });

    } catch (error) {
      console.error('Error searching external APIs:', error);
    }

    return leads;
  }

  private async searchApolloAPI(companyName: string, companyWebsite?: string): Promise<InsertLeadsEnrichment[]> {
    try {
      const apiEndpoint = 'https://api.apollo.io/v1/mixed_people/search';
      const response = await axios.post(apiEndpoint, {
        organization_names: [companyName],
        person_titles: ['manager', 'director', 'ceo', 'founder', 'owner', 'vp', 'president'],
        limit: 25
      }, {
        headers: {
          'Cache-Control': 'no-cache',
          'Content-Type': 'application/json',
          'X-Api-Key': this.apolloApiKey
        },
        timeout: 10000
      });

      return response.data.people?.map((person: any) => ({
        businessId: '', // Will be set by caller
        personId: person.id || this.generatePersonId(`${person.first_name} ${person.last_name}`, companyName),
        firstName: person.first_name,
        lastName: person.last_name,
        fullName: `${person.first_name} ${person.last_name}`,
        linkedinProfile: person.linkedin_url || '',
        email: person.email || '',
        mobileNumber: person.sanitized_phone || '',
        headline: person.headline || '',
        jobTitle: person.title || '',
        department: person.departments || this.identifyDepartment(person.title || ''),
        industry: person.organization?.industry || '',
        seniority: person.seniority ? [person.seniority] : this.identifySeniority(person.title || ''),
        city: person.city || '',
        state: person.state || '',
        country: person.country || '',
        photoUrl: person.photo_url || '',
        companyId: person.organization?.id || this.generateCompanyId(companyName),
        companyName: person.organization?.name || companyName,
        companyWebsite: person.organization?.website_url || companyWebsite || '',
        companySize: person.organization?.estimated_num_employees || '',
        companyLinkedin: person.organization?.linkedin_url || '',
        twitter: person.twitter_url || '',
        companyCity: person.organization?.primary_city || '',
        companyState: person.organization?.primary_state || '',
        companyCountry: person.organization?.primary_country || '',
        companyPhoneNumber: person.organization?.phone || '',
      })) || [];
    } catch (error) {
      console.error('Apollo API error:', error);
      return [];
    }
  }

  private async searchZoomInfoAPI(companyName: string, companyWebsite?: string): Promise<InsertLeadsEnrichment[]> {
    try {
      // ZoomInfo API implementation would go here
      // This is a placeholder for the API structure
      console.log('ZoomInfo API integration would be implemented here');
      return [];
    } catch (error) {
      console.error('ZoomInfo API error:', error);
      return [];
    }
  }

  private async searchHunterAPI(companyName: string, companyWebsite?: string): Promise<InsertLeadsEnrichment[]> {
    try {
      // Hunter.io API implementation would go here
      // This focuses more on email discovery
      console.log('Hunter.io API integration would be implemented here');
      return [];
    } catch (error) {
      console.error('Hunter API error:', error);
      return [];
    }
  }

  // Utility methods for data processing

  private deduplicateLeads(leads: InsertLeadsEnrichment[]): InsertLeadsEnrichment[] {
    const seen = new Set<string>();
    const deduplicated: InsertLeadsEnrichment[] = [];

    leads.forEach(lead => {
      const key = `${lead.fullName.toLowerCase()}-${lead.companyName.toLowerCase()}`;
      if (!seen.has(key)) {
        seen.add(key);
        deduplicated.push(lead);
      }
    });

    return deduplicated;
  }

  private async enhanceLeadsData(leads: InsertLeadsEnrichment[], companyName: string, companyWebsite?: string): Promise<InsertLeadsEnrichment[]> {
    return leads.map(lead => {
      // Enhance each lead with additional processing
      if (!lead.department || lead.department.length === 0) {
        lead.department = this.identifyDepartment(lead.jobTitle);
      }
      
      if (!lead.seniority || lead.seniority.length === 0) {
        lead.seniority = this.identifySeniority(lead.jobTitle);
      }
      
      if (!lead.industry) {
        lead.industry = this.extractIndustryFromJobTitle(lead.jobTitle);
      }

      if (!lead.companyWebsite && companyWebsite) {
        lead.companyWebsite = companyWebsite;
      }

      return lead;
    });
  }

  private parseFullName(fullName: string): { firstName: string; lastName: string } {
    const nameParts = fullName.trim().split(/\s+/);
    return {
      firstName: nameParts[0] || '',
      lastName: nameParts.slice(1).join(' ') || ''
    };
  }

  private identifyDepartment(jobTitle: string): string[] {
    const title = jobTitle.toLowerCase();
    const departments: string[] = [];

    Object.entries(this.roleKeywords).forEach(([department, keywords]) => {
      if (keywords.some(keyword => title.includes(keyword))) {
        departments.push(department);
      }
    });

    return departments.length > 0 ? departments : ['general'];
  }

  private identifySeniority(jobTitle: string): string[] {
    const title = jobTitle.toLowerCase();
    const seniority: string[] = [];

    Object.entries(this.seniorityLevels).forEach(([level, keywords]) => {
      if (keywords.some(keyword => title.includes(keyword))) {
        seniority.push(level);
      }
    });

    return seniority.length > 0 ? seniority : ['individual'];
  }

  private extractIndustryFromJobTitle(jobTitle: string): string {
    // Basic industry extraction from job title
    const title = jobTitle.toLowerCase();
    
    if (title.includes('software') || title.includes('developer') || title.includes('engineer')) {
      return 'Technology';
    }
    if (title.includes('sales') || title.includes('business development')) {
      return 'Sales';
    }
    if (title.includes('marketing') || title.includes('brand')) {
      return 'Marketing';
    }
    if (title.includes('finance') || title.includes('accounting')) {
      return 'Finance';
    }
    if (title.includes('hr') || title.includes('human resources')) {
      return 'Human Resources';
    }
    
    return '';
  }

  private generatePersonId(fullName: string, companyName: string): string {
    return `${fullName.toLowerCase().replace(/\s+/g, '-')}-${companyName.toLowerCase().replace(/\s+/g, '-')}`;
  }

  private generateCompanyId(companyName: string): string {
    return companyName.toLowerCase().replace(/\s+/g, '-');
  }

  private isValidPersonName(name: string): boolean {
    // Basic validation for person names
    const cleanName = name.trim();
    return cleanName.length >= 2 && 
           cleanName.length <= 50 && 
           /^[a-zA-Z\s\-'\.]+$/.test(cleanName) &&
           cleanName.split(/\s+/).length >= 1;
  }

  private isValidJobTitle(title: string): boolean {
    // Basic validation for job titles
    const cleanTitle = title.trim();
    return cleanTitle.length >= 2 && 
           cleanTitle.length <= 100 &&
           !cleanTitle.match(/^\d+$/) && // Not just numbers
           !cleanTitle.match(/^[^a-zA-Z]*$/); // Contains at least some letters
  }

  private extractEmailFromElement($element: cheerio.Cheerio<cheerio.Element>): string {
    // Look for email in href attributes
    const emailLink = $element.find('a[href^="mailto:"]').first().attr('href');
    if (emailLink) {
      return emailLink.replace('mailto:', '').split('?')[0];
    }

    // Look for email in text content
    const text = $element.text();
    const emailMatch = text.match(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z|a-z]{2,}\b/);
    return emailMatch ? emailMatch[0] : '';
  }

  private extractLinkedInFromElement($element: cheerio.Cheerio<cheerio.Element>): string {
    const linkedinLink = $element.find('a[href*="linkedin.com"]').first().attr('href');
    return linkedinLink || '';
  }

  private extractTwitterFromElement($element: cheerio.Cheerio<cheerio.Element>): string {
    const twitterLink = $element.find('a[href*="twitter.com"], a[href*="x.com"]').first().attr('href');
    return twitterLink || '';
  }

  private extractPhoneFromElement($element: cheerio.Cheerio<cheerio.Element>): string {
    // Look for phone in href attributes
    const phoneLink = $element.find('a[href^="tel:"]').first().attr('href');
    if (phoneLink) {
      return phoneLink.replace('tel:', '');
    }

    // Look for phone in text content
    const text = $element.text();
    const phoneMatch = text.match(/\+?[1-9]\d{0,3}[-\.\s]?\(?\d{1,4}\)?[-\.\s]?\d{1,4}[-\.\s]?\d{1,9}/);
    return phoneMatch ? phoneMatch[0] : '';
  }

  private extractPhotoFromElement($element: cheerio.Cheerio<cheerio.Element>): string {
    const img = $element.find('img').first();
    return img.attr('src') || img.attr('data-src') || '';
  }

  private async delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}
