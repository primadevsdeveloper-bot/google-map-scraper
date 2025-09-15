import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import ScraperConfig from "@/components/scraper-config";
import ResultsTable from "@/components/results-table";
import StatusBar from "@/components/status-bar";
import ExportDialog from "@/components/export-dialog";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { MapPin, Download, History, Bell, User } from "lucide-react";
import type { ScrapingJob, BusinessResult } from "@shared/schema";

export default function Dashboard() {
  const [selectedJobId, setSelectedJobId] = useState<string | null>(null);
  const [showExportDialog, setShowExportDialog] = useState(false);

  // Fetch all jobs
  const { data: jobs = [], isLoading: jobsLoading } = useQuery<ScrapingJob[]>({
    queryKey: ["/api/jobs"],
    refetchInterval: 2000, // Refresh every 2 seconds for real-time updates
  });

  // Fetch results for selected job
  const { data: results = [], isLoading: resultsLoading } = useQuery<BusinessResult[]>({
    queryKey: ["/api/jobs", selectedJobId, "results"],
    enabled: !!selectedJobId,
  });

  const latestJob = jobs[0];
  const currentJobId = selectedJobId || latestJob?.id;

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="border-b border-border bg-card">
        <div className="container mx-auto px-4">
          <div className="flex items-center justify-between h-16">
            <div className="flex items-center space-x-4">
              <div className="flex items-center space-x-2">
                <MapPin className="text-primary text-xl" />
                <h1 className="text-xl font-bold" data-testid="app-title">MapExtract Pro</h1>
              </div>
              <nav className="hidden md:flex space-x-6 ml-8">
                <a href="#" className="text-foreground hover:text-primary transition-colors" data-testid="nav-dashboard">
                  Dashboard
                </a>
                <a href="#" className="text-muted-foreground hover:text-foreground transition-colors" data-testid="nav-api">
                  API
                </a>
                <a href="#" className="text-muted-foreground hover:text-foreground transition-colors" data-testid="nav-pricing">
                  Pricing
                </a>
                <a href="#" className="text-muted-foreground hover:text-foreground transition-colors" data-testid="nav-docs">
                  Docs
                </a>
              </nav>
            </div>
            <div className="flex items-center space-x-4">
              <Button variant="ghost" size="sm" data-testid="button-notifications">
                <Bell className="h-4 w-4" />
              </Button>
              <Button variant="ghost" size="sm" data-testid="button-profile">
                <User className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </div>
      </header>

      <div className="flex h-[calc(100vh-64px)]">
        {/* Sidebar Configuration */}
        <div className="w-80 bg-card border-r border-border overflow-y-auto">
          <ScraperConfig onJobCreated={(jobId) => setSelectedJobId(jobId)} />
        </div>

        {/* Main Content Area */}
        <div className="flex-1 flex flex-col">
          {/* Status Bar */}
          <StatusBar currentJob={latestJob} />

          {/* Results Area */}
          <div className="flex-1 p-6">
            {/* Results Header */}
            <div className="flex items-center justify-between mb-6">
              <div>
                <h3 className="text-xl font-semibold mb-2" data-testid="text-results-title">
                  Scraping Results
                </h3>
                <p className="text-muted-foreground" data-testid="text-results-summary">
                  {latestJob ? (
                    <>Found {latestJob.totalFound || 0} businesses • 
                    {latestJob.completedAt ? 
                      ` Completed ${new Date(latestJob.completedAt).toLocaleString()}` :
                      ` ${latestJob.status}`
                    }</>
                  ) : (
                    "No scraping jobs yet"
                  )}
                </p>
              </div>
              <div className="flex items-center space-x-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setShowExportDialog(true)}
                  disabled={!currentJobId || results.length === 0}
                  data-testid="button-export"
                >
                  <Download className="h-4 w-4 mr-2" />
                  Export Data
                </Button>
              </div>
            </div>

            {/* Results Content */}
            {currentJobId ? (
              <Tabs defaultValue="table" className="space-y-6">
                <TabsList>
                  <TabsTrigger value="table" data-testid="tab-table">
                    Table View
                  </TabsTrigger>
                  <TabsTrigger value="json" data-testid="tab-json">
                    JSON
                  </TabsTrigger>
                  <TabsTrigger value="leads" data-testid="tab-leads">
                    Leads ({results.length})
                  </TabsTrigger>
                </TabsList>

                <TabsContent value="table" className="space-y-4">
                  <ResultsTable 
                    results={results}
                    isLoading={resultsLoading}
                  />
                </TabsContent>

                <TabsContent value="json" className="space-y-4">
                  <Card>
                    <CardHeader>
                      <CardTitle>JSON Output</CardTitle>
                    </CardHeader>
                    <CardContent>
                      <pre className="bg-muted/50 p-4 rounded-md overflow-auto text-sm max-h-96" data-testid="text-json-output">
                        {JSON.stringify(results.slice(0, 3), null, 2)}
                      </pre>
                    </CardContent>
                  </Card>
                </TabsContent>

                <TabsContent value="leads" className="space-y-4">
                  <Card>
                    <CardHeader>
                      <CardTitle>Business Leads</CardTitle>
                    </CardHeader>
                    <CardContent>
                      <p className="text-muted-foreground" data-testid="text-leads-placeholder">
                        Leads enrichment data will appear here when enabled.
                      </p>
                    </CardContent>
                  </Card>
                </TabsContent>
              </Tabs>
            ) : (
              <Card>
                <CardContent className="py-12 text-center">
                  <p className="text-muted-foreground" data-testid="text-no-results">
                    Start a scraping job to see results here.
                  </p>
                </CardContent>
              </Card>
            )}
          </div>
        </div>
      </div>

      {/* Export Dialog */}
      {showExportDialog && currentJobId && (
        <ExportDialog
          jobId={currentJobId}
          isOpen={showExportDialog}
          onClose={() => setShowExportDialog(false)}
        />
      )}
    </div>
  );
}
