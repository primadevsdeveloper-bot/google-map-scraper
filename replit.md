# Overview

MapExtract Pro is a full-stack web application for scraping Google Maps business data. The platform allows users to configure scraping jobs, monitor extraction progress in real-time, and export business data in multiple formats. It features a React frontend built with shadcn/ui components and a Node.js/Express backend with PostgreSQL database storage.

# User Preferences

Preferred communication style: Simple, everyday language.

# System Architecture

## Frontend Architecture
- **Framework**: React 18 with TypeScript, using Vite as the build tool
- **UI Library**: shadcn/ui components based on Radix UI primitives with Tailwind CSS styling
- **State Management**: TanStack Query (React Query) for server state management
- **Routing**: Wouter for lightweight client-side routing
- **Forms**: React Hook Form with Zod validation for type-safe form handling
- **Styling**: Tailwind CSS with CSS custom properties for theming

## Backend Architecture
- **Runtime**: Node.js with Express.js framework
- **Language**: TypeScript with ES modules
- **Database ORM**: Drizzle ORM for type-safe database operations
- **Build Process**: esbuild for server bundling, separate from client build

## Data Storage Architecture
- **Primary Database**: PostgreSQL (configured for Neon serverless)
- **ORM**: Drizzle ORM with connection pooling via @neondatabase/serverless
- **Schema Management**: Shared TypeScript schema definitions between client and server
- **Migrations**: Drizzle Kit for database migrations and schema management

## Core Business Logic
- **Scraping Engine**: Google Maps scraper service with configurable search methods
- **Data Enrichment**: Contact and leads enrichment services for enhanced business data
- **Job Management**: Asynchronous job processing with status tracking and progress updates
- **Export System**: Multi-format export capability (JSON, CSV, Excel) with customizable data views

## Authentication & Security
- **Session Management**: PostgreSQL session storage using connect-pg-simple
- **Data Validation**: Zod schemas for runtime type checking and validation
- **Error Handling**: Centralized error handling with proper HTTP status codes

## Development Environment
- **Replit Integration**: Custom Vite plugins for Replit development features
- **Hot Reload**: Vite dev server with React Fast Refresh
- **Type Safety**: Comprehensive TypeScript configuration with strict mode enabled

# External Dependencies

## Core Framework Dependencies
- **@neondatabase/serverless**: PostgreSQL serverless database connectivity
- **drizzle-orm**: Type-safe ORM with PostgreSQL dialect
- **@tanstack/react-query**: Server state management and caching
- **wouter**: Lightweight React routing library

## UI Component Dependencies
- **@radix-ui**: Comprehensive set of UI primitives for accessible components
- **tailwindcss**: Utility-first CSS framework for styling
- **class-variance-authority**: Type-safe variant API for component styling
- **lucide-react**: Icon library for consistent iconography

## Form and Validation Dependencies
- **react-hook-form**: Performant forms with minimal re-renders
- **@hookform/resolvers**: Validation resolver for React Hook Form
- **zod**: TypeScript-first schema validation library

## Development and Build Dependencies
- **vite**: Fast build tool and dev server
- **esbuild**: JavaScript bundler for server code
- **tsx**: TypeScript execution for development
- **@replit/vite-plugin-***: Replit-specific development enhancements

## Web Scraping Dependencies
- **axios**: HTTP client for API requests
- **cheerio**: Server-side HTML parsing for web scraping

## Data Processing Dependencies
- **date-fns**: Date utility library for formatting and manipulation
- **clsx**: Utility for constructing className strings conditionally