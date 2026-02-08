#!/usr/bin/env node

/**
 * Test script to merge a PR using GitHub App authentication
 * Mirrors the mergePR function from handleIterativeCodeReview
 * 
 * Usage: node test-merge-pr.mjs <owner> <repo> <prNumber> [mergeMethod]
 * Example: node test-merge-pr.mjs OSS-Doorway-Dev misanetcweeks-impressioncom-test 2 merge
 */

import axios from 'axios';
import { Octokit } from '@octokit/rest';
import { createAppAuth } from '@octokit/auth-app';

// Get GitHub App credentials from environment
let privateKey = process.env.OSS_DOORWAY_PRIVATE_KEY;
const GITHUB_APP_ID = process.env.OSS_DOORWAY_APP_ID;
const GITHUB_ORG = process.env.GITHUB_ORG || 'OSS-Doorway-Dev';

if (!privateKey || !GITHUB_APP_ID) {
  console.error('❌ Missing GitHub App credentials!');
  console.error('Please set OSS_DOORWAY_PRIVATE_KEY and OSS_DOORWAY_APP_ID environment variables');
  process.exit(1);
}

// Convert \n characters to actual newlines if they exist
if (privateKey.includes('\\n')) {
  privateKey = privateKey.replace(/\\n/g, '\n');
}

// Parse command line arguments
const args = process.argv.slice(2);
if (args.length < 3) {
  console.error('Usage: node test-merge-pr.mjs <owner> <repo> <prNumber> [mergeMethod]');
  console.error('Example: node test-merge-pr.mjs OSS-Doorway-Dev misanetcweeks-impressioncom-test 2 merge');
  process.exit(1);
}

const [owner, repo, prNumberStr, mergeMethod = 'merge'] = args;
const prNumber = parseInt(prNumberStr, 10);

if (isNaN(prNumber)) {
  console.error(`❌ Invalid PR number: ${prNumberStr}`);
  process.exit(1);
}

if (!['merge', 'squash', 'rebase'].includes(mergeMethod)) {
  console.error(`❌ Invalid merge method: ${mergeMethod}. Must be 'merge', 'squash', or 'rebase'`);
  process.exit(1);
}

console.log('='.repeat(80));
console.log('🧪 Testing PR Merge Function');
console.log('='.repeat(80));
console.log(`Repository: ${owner}/${repo}`);
console.log(`PR Number: ${prNumber}`);
console.log(`Merge Method: ${mergeMethod}`);
console.log('='.repeat(80));
console.log('');

/**
 * Get authenticated Octokit instance using GitHub App authentication
 * Mirrors how Probot provides context.octokit
 */
async function getAuthenticatedOctokit() {
  try {
    console.log('🔑 Step 1: Creating GitHub App auth instance...');
    const auth = createAppAuth({
      appId: GITHUB_APP_ID,
      privateKey: privateKey,
    });

    console.log('🔑 Step 2: Getting app token...');
    const { token: appToken } = await auth({ type: "app" });

    const octokit = new Octokit({
      auth: appToken,
      userAgent: 'OSS-Doorway-Test-Script'
    });

    console.log('🔑 Step 3: Finding installation for organization...');
    const { data: installations } = await octokit.apps.listInstallations();
    
    // Find installation for the target organization
    const installation = installations.find(inst => 
      inst.account?.login === owner || inst.account?.login === GITHUB_ORG
    ) || installations[0];

    if (!installation) {
      throw new Error(`GitHub App not installed in organization: ${owner} or ${GITHUB_ORG}`);
    }

    console.log(`✅ Found installation ID: ${installation.id} (${installation.account?.login || 'unknown'})`);

    console.log('🔑 Step 4: Getting installation token...');
    const { token: installationToken } = await auth({
      type: "installation",
      installationId: installation.id,
    });

    console.log('✅ Installation access token obtained successfully');

    // Create Octokit instance with installation token
    return new Octokit({
      auth: installationToken,
      userAgent: 'OSS-Doorway-Test-Script'
    });
  } catch (error) {
    console.error('❌ Error getting authenticated Octokit:', error.message);
    if (error.response) {
      console.error('   Status:', error.response.status);
      console.error('   Data:', JSON.stringify(error.response.data, null, 2));
    }
    throw error;
  }
}

/**
 * Merge PR using Octokit (mirrors mergePR function)
 */
async function mergePR(octokit, owner, repo, prNumber, mergeMethod) {
  try {
    console.log('');
    console.log('🔀 Step 5: Checking PR status...');
    const prResponse = await octokit.rest.pulls.get({
      owner: owner,
      repo: repo,
      pull_number: prNumber
    });
    
    const pr = prResponse.data;
    console.log(`   PR #${pr.number}: ${pr.title}`);
    console.log(`   State: ${pr.state}`);
    console.log(`   Mergeable: ${pr.mergeable === null ? 'unknown' : pr.mergeable}`);
    console.log(`   Head: ${pr.head.ref} (${pr.head.sha.substring(0, 7)})`);
    console.log(`   Base: ${pr.base.ref} (${pr.base.sha.substring(0, 7)})`);
    
    if (pr.state !== 'open') {
      throw new Error(`PR is ${pr.state}, cannot merge`);
    }
    
    if (pr.mergeable === false) {
      throw new Error('PR has merge conflicts and cannot be merged');
    }
    
    console.log('');
    console.log('🔀 Step 6: Attempting to merge PR...');
    const mergeResponse = await octokit.rest.pulls.merge({
      owner: owner,
      repo: repo,
      pull_number: prNumber,
      merge_method: mergeMethod
    });
    
    console.log('✅ PR merged successfully!');
    console.log(`   SHA: ${mergeResponse.data.sha}`);
    console.log(`   Merged: ${mergeResponse.data.merged}`);
    console.log(`   Message: ${mergeResponse.data.message}`);
    
    return true;
  } catch (error) {
    console.error('❌ Error merging PR:', error.message);
    if (error.status === 403) {
      console.error('   Permission denied - bot may not have pull_requests: write permission or merge access');
    } else if (error.status === 405) {
      console.error('   Merge not allowed - PR may have conflicts, be blocked by branch protection, or not be mergeable');
      if (error.response?.data) {
        console.error('   Details:', JSON.stringify(error.response.data, null, 2));
      }
    } else if (error.status === 404) {
      console.error('   PR not found - check owner, repo, and PR number');
    } else if (error.response) {
      console.error('   Status:', error.status);
      console.error('   Data:', JSON.stringify(error.response.data, null, 2));
    }
    return false;
  }
}

/**
 * Main execution
 */
async function main() {
  try {
    // Get authenticated Octokit instance
    const octokit = await getAuthenticatedOctokit();
    
    // Merge PR
    const success = await mergePR(octokit, owner, repo, prNumber, mergeMethod);
    
    console.log('');
    console.log('='.repeat(80));
    if (success) {
      console.log('✅ TEST PASSED: PR merge function works correctly!');
      console.log(`✅ PR #${prNumber} has been merged into ${owner}/${repo}`);
    } else {
      console.log('❌ TEST FAILED: PR merge function encountered an error');
      console.log('   Check the error messages above for details');
    }
    console.log('='.repeat(80));
    
    process.exit(success ? 0 : 1);
  } catch (error) {
    console.error('');
    console.error('='.repeat(80));
    console.error('❌ FATAL ERROR:', error.message);
    console.error('='.repeat(80));
    process.exit(1);
  }
}

// Run the script
main();
