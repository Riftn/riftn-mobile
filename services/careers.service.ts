/**
 * Careers, the app half of web's src/lib/api/dehub/careers.ts: companies that
 * confirmed a work email, their jobs, and applying with a Riftn account.
 */
import { apiClient } from "../libs/api.client";
import { xhrUploadFormData } from "../libs/xhr-upload";

export type Workplace = "remote" | "hybrid" | "onsite";
export type Employment = "full_time" | "part_time" | "contract" | "internship";
export const WORKPLACES: readonly Workplace[] = ["remote", "hybrid", "onsite"];
export const EMPLOYMENTS: readonly Employment[] = ["full_time", "part_time", "contract", "internship"];

export interface Company {
  id: string;
  name: string;
  slug: string;
  /** The confirmed work email's domain. */
  domain: string;
  address: string | null;
  username: string | null;
  avatarImageUrl: string | null;
}
export interface CompanyRow extends Company { openRoles: number }

export interface Job {
  id: string;
  title: string;
  /** The end of its link. Missing until the API has job links. */
  slug?: string;
  /** Ends of links it had before a rename; they still open it. */
  oldSlugs?: string[];
  /** CDN key of its picture, or ''. */
  imageUrl?: string;
  location: string;
  workplace: Workplace;
  employment: Employment;
  salary: string;
  description: string;
  riftnInterview: boolean;
  createdAt: string;
  expiresAt: string;
}
export interface MyJob extends Job { live: boolean; applicants: number }
export interface CompanyPage extends CompanyRow { jobs: Job[] }
export interface MyCareers { company: Company | null; jobs: MyJob[]; canSkipVideo: boolean }
export interface Applicant {
  id: string;
  name: string;
  message: string;
  link: string;
  createdAt: string;
  address: string;
  username: string | null;
  avatarImageUrl: string | null;
}
export type JobDraft = Pick<Job, "title" | "location" | "workplace" | "employment" | "salary" | "description" | "riftnInterview" | "imageUrl">;

async function call<T>(path: string, method: "GET" | "POST" | "PATCH" = "GET", body?: object, isAuthRequired = true): Promise<T> {
  // Refusals (a wrong code, a free email) are shown to the person, not logged.
  return (await apiClient.fetch<{ result: T }>(`/careers${path}`, { method, body, isAuthRequired, quiet: true })).result;
}

export const getCompanies = () => call<CompanyRow[]>("/companies", "GET", undefined, false);
export const getCompany = (slug: string) => call<CompanyPage>(`/companies/${encodeURIComponent(slug)}`, "GET", undefined, false);
export const getMyCareers = () => call<MyCareers>("/mine");
export const getAppliedJobs = () => call<string[]>("/applied");
export const sendWorkEmailCode = (email: string) => call<{ domain: string; link: string }>("/email", "POST", { email });
export const confirmCompany = (input: { email: string; code: string; name: string }) => call<MyCareers>("/company", "POST", input);
export const postJob = (job: JobDraft) => call<Job>("/jobs", "POST", job);
export const editJob = (id: string, job: JobDraft) => call<Job>(`/jobs/${id}`, "PATCH", job);
/** Uploads a picture for a job; answers with the key to save on it. */
export async function uploadJobPicture(uri: string): Promise<string> {
  const form = new FormData();
  // @ts-ignore RN FormData file shape
  form.append("picture", { uri, name: `job_${Date.now()}.jpg`, type: "image/jpeg" } as any);
  const key = await xhrUploadFormData<unknown>({ endpoint: "/careers/picture", formData: form, abortRef: { current: false } });
  if (typeof key !== "string") throw new Error("Upload failed");
  return key;
}
export const setJobOpen = (id: string, open: boolean) => call<Job>(`/jobs/${id}/open`, "POST", { open });
export const applyToJob = (id: string, input: { name: string; message: string; link: string }) => call<{ applied: true }>(`/jobs/${id}/apply`, "POST", input);
export const getApplicants = (id: string) => call<Applicant[]>(`/jobs/${id}/applicants`);
