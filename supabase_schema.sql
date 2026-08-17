-- =====================================================================
-- DHVANINET SUPABASE DATABASE SCHEMA
-- Copy and paste this script directly into the SQL Editor of your
-- Supabase Dashboard (https://supabase.com/dashboard/project/axlfhwmwxskwqwkwpkue/sql)
-- and click "RUN" to create the required tables.
-- =====================================================================

-- Table: analyses
CREATE TABLE IF NOT EXISTS analyses (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
    filename TEXT NOT NULL,
    duration TEXT,
    lat NUMERIC,
    lng NUMERIC,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- Table: predictions
CREATE TABLE IF NOT EXISTS predictions (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    analysis_id UUID REFERENCES analyses(id) ON DELETE CASCADE,
    species_name TEXT NOT NULL,
    confidence NUMERIC NOT NULL,
    species_code TEXT NOT NULL,
    is_top BOOLEAN DEFAULT false,
    highlight_start NUMERIC,
    highlight_end NUMERIC
);

-- Enable Row Level Security (RLS)
ALTER TABLE analyses ENABLE ROW LEVEL SECURITY;
ALTER TABLE predictions ENABLE ROW LEVEL SECURITY;

-- Create policies so users can only see/insert their own analyses
CREATE POLICY "Users can insert their own analyses" 
ON analyses FOR INSERT 
TO authenticated 
WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can view their own analyses" 
ON analyses FOR SELECT 
TO authenticated 
USING (auth.uid() = user_id);

-- Create policies for linked predictions
CREATE POLICY "Users can insert predictions for their analyses" 
ON predictions FOR INSERT 
TO authenticated 
WITH CHECK (
    EXISTS (
        SELECT 1 FROM analyses 
        WHERE analyses.id = predictions.analysis_id 
        AND analyses.user_id = auth.uid()
    )
);

CREATE POLICY "Users can view predictions for their analyses" 
ON predictions FOR SELECT 
TO authenticated 
USING (
    EXISTS (
        SELECT 1 FROM analyses 
        WHERE analyses.id = predictions.analysis_id 
        AND analyses.user_id = auth.uid()
    )
);
