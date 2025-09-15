import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { insertScrapingJobSchema, SearchMethods } from "@shared/schema";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { useToast } from "@/hooks/use-toast";
import { ChevronDown, Play, Save, Settings } from "lucide-react";
import { z } from "zod";

const formSchema = insertScrapingJobSchema.omit({ searchTerms: true }).extend({
  searchTermsText: z.string().min(1, "Search terms are required"),
});

type FormData = z.infer<typeof formSchema>;

interface ScraperConfigProps {
  onJobCreated?: (jobId: string) => void;
}

export default function ScraperConfig({ onJobCreated }: ScraperConfigProps) {
  const [isAdvancedOpen, setIsAdvancedOpen] = useState(false);
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const form = useForm<FormData>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      searchTermsText: "",
      location: "",
      categories: [],
      searchMethod: SearchMethods.SEARCH_LOCATION,
      maxResults: 1000,
      searchRadius: 10,
      enableContactEnrichment: true,
      enableLeadsEnrichment: false,
      enableReviews: true,
      enableImages: false,
    },
  });

  const createJobMutation = useMutation({
    mutationFn: async (data: FormData) => {
      const { searchTermsText, ...jobData } = data;
      const searchTerms = searchTermsText
        .split(",")
        .map(term => term.trim())
        .filter(term => term.length > 0);

      const response = await apiRequest("POST", "/api/jobs", {
        ...jobData,
        searchTerms,
      });
      return response.json();
    },
    onSuccess: (job) => {
      toast({
        title: "Scraping job started",
        description: `Job ${job.id} has been created and will start shortly.`,
      });
      queryClient.invalidateQueries({ queryKey: ["/api/jobs"] });
      onJobCreated?.(job.id);
      form.reset();
    },
    onError: (error) => {
      toast({
        title: "Failed to start job",
        description: error instanceof Error ? error.message : "Unknown error occurred",
        variant: "destructive",
      });
    },
  });

  const onSubmit = (data: FormData) => {
    createJobMutation.mutate(data);
  };

  return (
    <div className="p-6">
      <div className="flex items-center justify-between mb-6">
        <h2 className="text-lg font-semibold" data-testid="text-config-title">
          Scraper Configuration
        </h2>
        <Button variant="ghost" size="sm" data-testid="button-config-settings">
          <Settings className="h-4 w-4" />
        </Button>
      </div>

      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
          {/* Search Method */}
          <FormField
            control={form.control}
            name="searchMethod"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Search Method</FormLabel>
                <Select onValueChange={field.onChange} defaultValue={field.value}>
                  <FormControl>
                    <SelectTrigger data-testid="select-search-method">
                      <SelectValue placeholder="Select search method" />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent>
                    <SelectItem value={SearchMethods.SEARCH_LOCATION}>
                      Search Terms + Location
                    </SelectItem>
                    <SelectItem value={SearchMethods.DIRECT_URLS}>
                      Direct URLs
                    </SelectItem>
                    <SelectItem value={SearchMethods.PLACE_IDS}>
                      Place IDs
                    </SelectItem>
                    <SelectItem value={SearchMethods.COORDINATES}>
                      Geographic Coordinates
                    </SelectItem>
                  </SelectContent>
                </Select>
                <FormMessage />
              </FormItem>
            )}
          />

          {/* Search Terms */}
          <FormField
            control={form.control}
            name="searchTermsText"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Search Terms</FormLabel>
                <FormControl>
                  <Textarea
                    placeholder="restaurant, cafe, bar, hotel"
                    className="resize-none"
                    rows={3}
                    data-testid="input-search-terms"
                    {...field}
                  />
                </FormControl>
                <p className="text-xs text-muted-foreground">
                  Comma-separated search terms
                </p>
                <FormMessage />
              </FormItem>
            )}
          />

          {/* Location */}
          <FormField
            control={form.control}
            name="location"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Location</FormLabel>
                <FormControl>
                  <Input
                    placeholder="New York, NY"
                    data-testid="input-location"
                    value={field.value || ""}
                    onChange={field.onChange}
                    onBlur={field.onBlur}
                    name={field.name}
                    ref={field.ref}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          {/* Search Radius */}
          <FormField
            control={form.control}
            name="searchRadius"
            render={({ field }) => (
              <FormItem>
                <div className="flex items-center justify-between">
                  <FormLabel>Search Radius</FormLabel>
                  <span className="text-sm text-muted-foreground">
                    {field.value} km
                  </span>
                </div>
                <FormControl>
                  <Slider
                    min={1}
                    max={50}
                    step={1}
                    value={[field.value || 10]}
                    onValueChange={(value) => field.onChange(value[0])}
                    data-testid="slider-search-radius"
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          {/* Data Enrichment */}
          <div className="space-y-4">
            <Label className="text-sm font-medium">Data Enrichment</Label>
            
            <FormField
              control={form.control}
              name="enableContactEnrichment"
              render={({ field }) => (
                <FormItem className="flex flex-row items-start space-x-3 space-y-0">
                  <FormControl>
                    <Checkbox
                      checked={field.value || false}
                      onCheckedChange={field.onChange}
                      data-testid="checkbox-contact-enrichment"
                    />
                  </FormControl>
                  <div className="space-y-1 leading-none">
                    <FormLabel className="text-sm font-medium">
                      Company Contact Details
                    </FormLabel>
                    <p className="text-xs text-muted-foreground">
                      Social media, emails from websites
                    </p>
                  </div>
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="enableLeadsEnrichment"
              render={({ field }) => (
                <FormItem className="flex flex-row items-start space-x-3 space-y-0">
                  <FormControl>
                    <Checkbox
                      checked={field.value || false}
                      onCheckedChange={field.onChange}
                      data-testid="checkbox-leads-enrichment"
                    />
                  </FormControl>
                  <div className="space-y-1 leading-none">
                    <FormLabel className="text-sm font-medium">
                      Business Leads Enrichment
                    </FormLabel>
                    <p className="text-xs text-muted-foreground">
                      LinkedIn profiles, contact info
                    </p>
                  </div>
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="enableReviews"
              render={({ field }) => (
                <FormItem className="flex flex-row items-start space-x-3 space-y-0">
                  <FormControl>
                    <Checkbox
                      checked={field.value || false}
                      onCheckedChange={field.onChange}
                      data-testid="checkbox-reviews"
                    />
                  </FormControl>
                  <div className="space-y-1 leading-none">
                    <FormLabel className="text-sm font-medium">
                      Reviews & Ratings
                    </FormLabel>
                    <p className="text-xs text-muted-foreground">
                      Customer reviews and ratings
                    </p>
                  </div>
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="enableImages"
              render={({ field }) => (
                <FormItem className="flex flex-row items-start space-x-3 space-y-0">
                  <FormControl>
                    <Checkbox
                      checked={field.value || false}
                      onCheckedChange={field.onChange}
                      data-testid="checkbox-images"
                    />
                  </FormControl>
                  <div className="space-y-1 leading-none">
                    <FormLabel className="text-sm font-medium">
                      Images & Media
                    </FormLabel>
                    <p className="text-xs text-muted-foreground">
                      Business photos and images
                    </p>
                  </div>
                </FormItem>
              )}
            />
          </div>

          {/* Advanced Settings */}
          <Collapsible open={isAdvancedOpen} onOpenChange={setIsAdvancedOpen}>
            <CollapsibleTrigger asChild>
              <Button
                variant="outline"
                className="w-full justify-between"
                type="button"
                data-testid="button-advanced-settings"
              >
                Advanced Settings
                <ChevronDown className={`h-4 w-4 transition-transform ${isAdvancedOpen ? 'rotate-180' : ''}`} />
              </Button>
            </CollapsibleTrigger>
            <CollapsibleContent className="space-y-4 pt-4">
              <FormField
                control={form.control}
                name="maxResults"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Max Results</FormLabel>
                    <FormControl>
                      <Input
                        type="number"
                        min={1}
                        max={10000}
                        data-testid="input-max-results"
                        value={field.value || ""}
                        onChange={(e) => field.onChange(Number(e.target.value))}
                        onBlur={field.onBlur}
                        name={field.name}
                        ref={field.ref}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </CollapsibleContent>
          </Collapsible>

          {/* Action Buttons */}
          <div className="space-y-3 pt-4 border-t border-border">
            <Button
              type="submit"
              className="w-full"
              disabled={createJobMutation.isPending}
              data-testid="button-start-scraping"
            >
              <Play className="h-4 w-4 mr-2" />
              {createJobMutation.isPending ? "Starting..." : "Start Scraping"}
            </Button>
            <Button
              type="button"
              variant="secondary"
              className="w-full"
              data-testid="button-save-config"
            >
              <Save className="h-4 w-4 mr-2" />
              Save Configuration
            </Button>
          </div>
        </form>
      </Form>
    </div>
  );
}
