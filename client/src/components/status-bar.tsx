import { Button } from "@/components/ui/button";
import { History, Download } from "lucide-react";
import type { ScrapingJob, JobStatus } from "@shared/schema";

interface StatusBarProps {
  currentJob?: ScrapingJob;
}

export default function StatusBar({ currentJob }: StatusBarProps) {
  const getStatusColor = (status: string) => {
    switch (status) {
      case "running":
        return "bg-yellow-500";
      case "completed":
        return "bg-green-500";
      case "failed":
        return "bg-red-500";
      case "cancelled":
        return "bg-gray-500";
      default:
        return "bg-blue-500";
    }
  };

  const getStatusText = (status: string, progress?: number) => {
    switch (status) {
      case "pending":
        return "Waiting to start";
      case "running":
        return `Scraping in progress... ${progress || 0}%`;
      case "completed":
        return "Scraping completed";
      case "failed":
        return "Scraping failed";
      case "cancelled":
        return "Scraping cancelled";
      default:
        return "Ready to scrape";
    }
  };

  return (
    <div className="bg-muted/50 border-b border-border px-6 py-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center space-x-4">
          <div className="flex items-center space-x-2">
            <div 
              className={`w-2 h-2 rounded-full ${
                currentJob ? getStatusColor(currentJob.status) : 'bg-gray-400'
              } ${currentJob?.status === 'running' ? 'animate-pulse' : ''}`}
              data-testid="status-indicator"
            />
            <span className="text-sm font-medium" data-testid="text-status">
              {currentJob ? getStatusText(currentJob.status, currentJob.progress || 0) : "Ready to scrape"}
            </span>
          </div>
          {currentJob && (
            <div className="text-sm text-muted-foreground" data-testid="text-job-info">
              {currentJob.completedAt 
                ? `Completed ${new Date(currentJob.completedAt).toLocaleString()}`
                : `Started ${new Date(currentJob.createdAt!).toLocaleString()}`
              } • {currentJob.totalFound || 0} results
            </div>
          )}
        </div>
        <div className="flex items-center space-x-2">
          <Button 
            variant="ghost" 
            size="sm"
            data-testid="button-history"
          >
            <History className="h-4 w-4 mr-1" />
            History
          </Button>
          <Button 
            variant="ghost" 
            size="sm"
            disabled={!currentJob || currentJob.status !== "completed"}
            data-testid="button-export-quick"
          >
            <Download className="h-4 w-4 mr-1" />
            Export
          </Button>
        </div>
      </div>
      
      {/* Progress Bar */}
      {currentJob?.status === "running" && (
        <div className="mt-2">
          <div className="w-full bg-gray-200 rounded-full h-1.5">
            <div 
              className="bg-primary h-1.5 rounded-full transition-all duration-300"
              style={{ width: `${currentJob.progress || 0}%` }}
              data-testid="progress-bar"
            />
          </div>
        </div>
      )}
    </div>
  );
}
