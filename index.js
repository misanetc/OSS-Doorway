 /**
 * This is the main entrypoint to your Probot app
 * @param {import('probot').Probot} app
 */
import mongoose from "mongoose";
import fs from "fs";
import readline from "readline";

import { gameFunction } from "./src/gamification.js";
import { MongoDB } from "./src/database.js";
import { getQuestConfig } from "./src/config/questConfigGenerator.js";
import { getGeneralResponses } from "./src/config/responseGenerator.js";
import { ConfigService } from "./src/services/configService.js";

const questConfig = getQuestConfig();
const responses = getGeneralResponses();

const db = new MongoDB();
await db.connect();

await checkOSSRepo();


export default (app) => {
  app.on("issues.opened", async (context) => {
    const { owner, repo } = context.repo();
    if (context.payload.issue.user.type === "Bot") return;
    // edge case: OSS repo also under user/org
    if (owner + "/" + repo == process.env.OSS_REPO) return;
    
    // Ignore issues that mention users in the title or body
    const issueTitle = context.payload.issue.title;
    const issueBody = context.payload.issue.body || '';
    if (issueTitle.includes('@') || issueBody.includes('@')) {
      console.log(`[OSS-Doorway] Ignoring issue with user mention: ${issueTitle.substring(0, 50)}...`);
      return;
    }
    
    const user = context.payload.issue.user;
    const issueComment = context.issue({
      body: responses.newIssue,
    });

    try {
      context.octokit.rest.issues.createComment(issueComment);
    } catch (error) {
      console.error("Error commenting: ", error);
    }

    return;
  });
  app.on("issue_comment.created", async (context) => {
    const user = context.payload.comment.user.login;
    const { owner, repo } = context.repo();
    // edge case: OSS repo also under user/org
    if (owner + "/" + repo == process.env.OSS_REPO) return;
    const comment = context.payload.comment.body;

    // Ignore comments that mention users (e.g., @username)
    if (comment.includes('@')) {
      console.log(`[OSS-Doorway] Ignoring comment with user mention: ${comment.substring(0, 50)}...`);
      return;
    }

    // --- NEW LOGIC: extract dbUser from repo name ---
    // For custom repos created by createCustomRepos, the full repo name is the database key
    // For legacy repos, we need to handle both formats
    let dbUser = repo;
    
    // Check if this is a custom repo (created by createCustomRepos)
    // Custom repos have the format: username-sequenceId-oss-doorway
    if (repo.includes('-oss-doorway')) {
      // Use the full repo name as the database key for custom repos
      dbUser = repo;
    } else if (repo.endsWith('-custom-oss-doorway')) {
      // Legacy format - remove the -custom-oss-doorway suffix
      dbUser = repo.replace(/-custom-oss-doorway$/, '');
    }
    // --- END NEW LOGIC ---

    // admin commands
    if (comment.startsWith("/")) {
      // Special handling for markascompleted - allow users to mark their own tasks
      if (comment.trim() === "/markascompleted") {
        // Allow markascompleted for all users (they can only mark their own tasks)
        await parseCommand(context, owner, comment);
      } else if (comment.startsWith("/bypass")) {
        // Special handling for bypass - allow only admins
        if (await isClassAdmin(context, owner, user)) {
          // Check if bypass command has the correct format: /bypass Q1 T1 (case-insensitive) or just /bypass
          const bypassMatch = comment.trim().match(/^\/bypass\s+(q\d+)\s+(t\d+)$/i);
          const simpleBypassMatch = comment.trim().match(/^\/bypass$/i);
          
          if (bypassMatch || simpleBypassMatch) {
            await parseCommand(context, owner, comment);
          } else {
            issueComment(context, "❌ Invalid bypass format. Use: `/bypass` (current task) or `/bypass Q1 T1` (specific task)");
          }
        } else {
          issueComment(context, "Access denied. Only class admins can use bypass commands.");
        }
      } else if (await isAdmin(context, owner, user) || context.payload.comment.user.type === "Bot") {
        // Other admin commands require admin permissions
        await parseCommand(context, owner, comment);
      } else {
        issueComment(context, "You need to be a repo or org owner to run / commands.");
      }
    } 
    else if (comment.toLowerCase().trim() === "help"){
      try{
        await connectToDatabase();
        var user_document = await db.downloadUserData(dbUser);
        await gameFunction.giveHint(user_document.user_data, context, db);
        db.updateData(user_document);
        mongoose.disconnect();
      }
      catch (error) {
        console.log(error);
      }
    }
    else if (comment.toLowerCase().trim() === "hint"){
      try{
        await connectToDatabase();
        var user_document = await db.downloadUserData(dbUser);
        await gameFunction.giveHint(user_document.user_data, context, db);
        db.updateData(user_document);
        mongoose.disconnect();
      }
      catch (error) {
        console.log(error);
      }
    }

    // quest response
    else {
      if (context.payload.comment.user.type === "Bot") return;
      try {
        await connectToDatabase();
        var user_document = await db.downloadUserData(dbUser);
        await gameFunction.validateTask(user_document.user_data, context, user, db);
        db.updateData(user_document);
        mongoose.disconnect();
      } catch (error) {
        issueComment(
          context,
          "user " +
            dbUser +
            " commented but does not yet exist in database. /new_user <user>"
        );
        console.log(error);
      }
    }
  });

  // Cache monitoring via console logging (Probot doesn't support HTTP routes directly)
  // Cache statistics are available via ConfigService.getCacheStats()
  // Cache management is available via ConfigService methods
  console.log('📊 [CACHE] Cache monitoring available via ConfigService methods:');
  console.log('  - ConfigService.getCacheStats() - Get cache statistics');
  console.log('  - ConfigService.logCacheStatus() - Log current cache status');
  console.log('  - ConfigService.clearCache() - Clear all cache');
  console.log('  - ConfigService.deleteCacheKey(groupId) - Delete specific entry');
};

async function connectToDatabase() {
  try {
    await mongoose.connect(`${process.env.URI}/${process.env.DB_NAME}`);
    // console.log("Database connected successfully");
  } catch (err) {
    console.error("Database connection error:", err);
    process.exit(1); // fail code
  }
}

// Call the async function
// match and break down / command
async function parseCommand(context, org, comment) {
  const regex = /^(\/(new_user|del_user|del_repo|reset_repo|create_repos|create_custom_repos|markascompleted|bypass|accept|cache))(\s+(.+))?$/;
  const match = comment.match(regex);
  if (match) {
    const command = match[2];
    var argument = match[4];

    var response = "";
    var status = false;

    // detect command
    if (command) {
      const { owner, repo } = context.repo();
      switch (command) {
        case "create_repos":
          const users = argument.split(',').map(user => user.trim());
          response = await gameFunction.createRepos(context, org, users, db); 
          break;
        case "create_custom_repos":
          if (!argument) {
            response = "Usage: /create_custom_repos <users> <sequence_file>\nExample: /create_custom_repos user1,user2,user3 custom_sequence.json";
            break;
          }
          const parts = argument.split(' ');
          if (parts.length < 2) {
            response = "Usage: /create_custom_repos <users> <sequence_file>\nExample: /create_custom_repos user1,user2,user3 custom_sequence.json";
            break;
          }
          const sequenceFile = parts.pop(); // Get the last part as the sequence file
          const userList = parts.join(' ').split(',').map(user => user.trim());
          response = await gameFunction.createCustomRepos(context, org, userList, sequenceFile, db);
          break;
        case "new_user":
          // create user
          status = await db.createUser(argument);
          if (status) {
            response = responses.newUserResponse;
            var user_document = await db.downloadUserData(argument);
            await gameFunction.acceptQuest(context, user_document.user_data, "Q0");
            // update readme and data
            await gameFunction.updateReadme(
              owner,
              repo,
              context,
              user_document.user_data
            );
            await db.updateData(user_document);
          } else {
            response = "Failed to create new user, user already exists";
          }
          break;
        case "del_user":
          // wipe user from database
          await db.wipeUser(argument);
          response = "user wipe complete";
          break;
        case "del_repo":
          // delete repo
          response = await gameFunction.deleteRepo(context, owner, argument);
          break;
        case "reset_repo": // does not delete
          try {
            await gameFunction.resetReadme(org, argument, context);
            await gameFunction.closeIssues(context);
            response = "repo reset successful";
          } catch {
            response = "repo reset failed";
          }
          break;
        case "new_hint":
          // create hint
          status = await db.createHint(argument);
          if (status) {
            response = "Hint added";
          } else {
            response = "Failed to create hint";
          }
          break;
        case "markascompleted":
          // mark current task as completed and award all points
          response = await gameFunction.markAsCompleted(context, org, db);
          break;
        case "bypass":
          // bypass task validation and award full points (admin only)
          response = await bypassTask(context, org, argument);
          break;
        case "accept":
          // Accept/unlock a quest directly (e.g., /accept Q2)
          if (!argument) {
            response = "Usage: /accept <QuestId> (e.g., /accept Q2)";
            break;
          }
          try {
            await connectToDatabase();
            let dbUser = repo;
            if (repo.includes('-oss-doorway')) {
              dbUser = repo;
            } else if (repo.endsWith('-custom-oss-doorway')) {
              dbUser = repo.replace(/-custom-oss-doorway$/, '');
            }
            var user_document = await db.downloadUserData(dbUser);
            response = await gameFunction.acceptQuest(context, user_document.user_data, argument.trim().toUpperCase());
            await db.updateData(user_document);
            mongoose.disconnect();
            response = response ? `Accepted quest ${argument.trim().toUpperCase()}` : `Failed to accept quest ${argument.trim().toUpperCase()}`;
          } catch (e) {
            response = `Error: ${e.message}`;
          }
          break;
        case "cache":
          // Admin cache management
          // Usage:
          //   /cache clear-all
          //   /cache delete <groupId>
          //   /cache reload <groupId>  (deletes raw+processed)
          try {
            if (!argument) {
              response = "Usage: /cache <clear-all|delete <groupId>|reload <groupId>>";
              break;
            }
            const args = argument.trim().split(/\s+/);
            const subcmd = args[0].toLowerCase();
            if (subcmd === "clear-all") {
              ConfigService.clearCache();
              response = "✅ Cache cleared (all keys).";
            } else if (subcmd === "delete") {
              const groupId = args[1];
              if (!groupId) {
                response = "Usage: /cache delete <groupId>";
                break;
              }
              await ConfigService.deleteCacheKey(groupId);
              await ConfigService.deleteProcessedQuestConfigCache(groupId);
              response = `✅ Cache deleted for groupId: ${groupId}.`;
            } else if (subcmd === "reload") {
              const groupId = args[1];
              if (!groupId) {
                response = "Usage: /cache reload <groupId>";
                break;
              }
              await ConfigService.deleteCacheKey(groupId);
              await ConfigService.deleteProcessedQuestConfigCache(groupId);
              response = `✅ Cache deleted for groupId: ${groupId}. It will be reloaded on next access.`;
            } else {
              response = "Usage: /cache <clear-all|delete <groupId>|reload <groupId>>";
            }
          } catch (e) {
            response = `❌ Cache operation failed: ${e.message}`;
          }
          break;
        default:
          response = responses.invalidCommand;
          break;
      }

      // feedback
      if (response !== "") {
        issueComment(context, response);
      }
    }
  }else{
    issueComment(context, responses.invalidCommand);
  }
}

async function issueComment(context, msg) {
  const issueComment = context.issue({ body: msg });
  try {
    await context.octokit.rest.issues.createComment(issueComment);
  } catch (error) {
    console.error("Error creating issue comment: ", error);
  }
}

async function isAdmin(context, org, username) {
  try {
    // Check if context.octokit.rest exists
    if (!context.octokit || !context.octokit.rest) {
      // console.log(`[isAdmin] context.octokit.rest not available, defaulting to non-admin for ${username}`);
      return false;
    }
    
    // Try to get organization owners
    try {
      const owner_list = await context.octokit.rest.orgs.listMembers({
        org,
        role: "owner",
      });
      
      if (owner_list && owner_list.data) {
        const owners = owner_list.data.map(user => user.login);
        return owners.includes(username);
      }
    } catch (orgError) {
      // console.log(`[isAdmin] Could not check org members for ${username}:`, orgError.message);
    }
    
    // If we can't get the owner list, fall back to checking if user is the org itself
    // This handles cases where the user might be the organization owner
    if (username === org) {
      // console.log(`[isAdmin] Username ${username} matches org ${org}, granting admin access`);
      return true;
    }
    
    // Fallback: check if user has admin access to the repository
    try {
      const { owner, repo } = context.repo();
      const repoAccess = await context.octokit.rest.repos.getCollaboratorPermissionLevel({
        owner,
        repo,
        username
      });
      
      // Allow admin, write, or maintain permissions
      if (repoAccess && repoAccess.data && 
          ['admin', 'write', 'maintain'].includes(repoAccess.data.permission)) {
        // console.log(`[isAdmin] User ${username} has ${repoAccess.data.permission} permission on ${owner}/${repo}`);
        return true;
      }
    } catch (repoError) {
              // console.log(`[isAdmin] Could not check repo permissions for ${username}:`, repoError.message);
    }
    
    // console.log(`[isAdmin] User ${username} is not an admin in ${org}`);
    return false;
    
  } catch (error) {
    console.error(`[isAdmin] Unexpected error checking admin status for ${username} in ${org}:`, error.message);
    
    // If all checks fail, default to false (not admin) instead of throwing error
    // console.log(`[isAdmin] Defaulting to non-admin for ${username} in ${org}`);
    return false;
  }
}

// Function to check if user is an admin for the specific class
async function isClassAdmin(context, org, username) {
  try {
    // Get repository information to determine the class/group
    const { repo } = context.repo();
    
    // Connect to management database to check admin status
    const managementDbUri = process.env.OSS_DOORWAY_DB_URI || "mongodb+srv://jadyn:290794@gamification.nwes9ze.mongodb.net/management?retryWrites=true&w=majority&appName=gamification";
    const managementDbName = "management"; // Hardcoded to ensure correct database
    
    console.log(`[isClassAdmin] Connecting to management database: ${managementDbName}`);
    console.log(`[isClassAdmin] Checking admin status for user: ${username}`);
    console.log(`[isClassAdmin] Repository: ${repo}`);
    console.log(`[isClassAdmin] Organization: ${org}`);
    
    // Create a new connection to the OSS-Management database
    const managementConnection = mongoose.createConnection(managementDbUri, {
      dbName: managementDbName
    });
    
    // Wait for the connection to be established
    await new Promise((resolve, reject) => {
      managementConnection.once('connected', resolve);
      managementConnection.once('error', reject);
      // Add timeout
      setTimeout(() => reject(new Error('Connection timeout')), 10000);
    });
    
    try {
      // Query the groups collection to find the group that contains this repository
      // Repository names follow the pattern: username-classname
      console.log(`[isClassAdmin] Extracting group name from repo: ${repo}`);
      const groupName = extractGroupNameFromRepo(repo);
      
      if (!groupName) {
        console.log(`[isClassAdmin] Could not extract group name from repo: ${repo}`);
        return false;
      }
      
      console.log(`[isClassAdmin] Extracted group name: ${groupName}`);
      console.log(`[isClassAdmin] Looking for group: ${groupName}`);
      
      // Query the groups collection for this group (case-insensitive)
      const groupsCollection = managementConnection.db.collection('groups');
      
      // First try exact match
      let group = await groupsCollection.findOne({ groupName: groupName });
      
      // If not found, try case-insensitive search
      if (!group) {
        console.log(`[isClassAdmin] Exact match not found for: ${groupName}, trying case-insensitive search...`);
        group = await groupsCollection.findOne({ 
          groupName: { $regex: new RegExp(`^${groupName}$`, 'i') }
        });
      }
      
      // If still not found, try searching for variations with spaces instead of hyphens
      if (!group) {
        console.log(`[isClassAdmin] Case-insensitive search failed, trying space variations...`);
        const spaceVariations = generateGroupNameVariations(groupName);
        
        for (const variation of spaceVariations) {
          console.log(`[isClassAdmin] Trying variation: "${variation}"`);
          group = await groupsCollection.findOne({ 
            groupName: { $regex: new RegExp(`^${escapeRegex(variation)}$`, 'i') }
          });
          if (group) {
            console.log(`[isClassAdmin] Found group with variation: "${variation}"`);
            break;
          }
        }
      }
      
      if (!group) {
        console.log(`[isClassAdmin] Group not found: ${groupName} (all search variations failed)`);
        return false;
      }
      
      console.log(`[isClassAdmin] Group found: ${group.groupName}, checking admins...`);
      
      // Check if the user is an admin for this group
      if (group.admins && Array.isArray(group.admins)) {
        console.log(`[isClassAdmin] Found ${group.admins.length} admins in group`);
        
        const isAdminUser = group.admins.some(admin => 
          admin.githubUsername && admin.githubUsername.toLowerCase() === username.toLowerCase()
        );
        
        if (isAdminUser) {
          console.log(`[isClassAdmin] User ${username} is an admin for group ${groupName}`);
          return true;
        }
      }
      
      console.log(`[isClassAdmin] User ${username} is not an admin for group ${groupName}`);
      return false;
      
    } catch (dbError) {
      console.error(`[isClassAdmin] Database error checking admin status:`, dbError.message);
      return false;
    } finally {
      // Close the management database connection
      try {
        await managementConnection.close();
        console.log(`[isClassAdmin] Closed connection to OSS-Management database`);
      } catch (disconnectError) {
        console.error(`[isClassAdmin] Error closing management DB connection:`, disconnectError.message);
      }
    }
    
  } catch (error) {
    console.error(`[isClassAdmin] Unexpected error checking admin status for ${username}:`, error.message);
    
    // If check fails, default to false (not admin) for security
    return false;
  }
}

// Helper function to extract group name from repository name
function extractGroupNameFromRepo(repoName) {
  // Repository names follow the pattern: username-classname
  // Examples: "student1-devil-red", "student2-superstar"
  const parts = repoName.split('-');
  
  if (parts.length < 2) {
    return null;
  }
  
  // Remove the username (first part) and join the rest as the group name
  const groupName = parts.slice(1).join('-');
  return groupName;
}

// Helper function to generate variations of group names (hyphens vs spaces)
function generateGroupNameVariations(groupName) {
  const variations = [];
  
  // Original with hyphens
  variations.push(groupName);
  
  // Replace hyphens with spaces
  const withSpaces = groupName.replace(/-/g, ' ');
  if (withSpaces !== groupName) {
    variations.push(withSpaces);
  }
  
  // Replace spaces with hyphens (in case original had spaces)
  const withHyphens = groupName.replace(/\s+/g, '-');
  if (withHyphens !== groupName) {
    variations.push(withHyphens);
  }
  
  // Handle common patterns like "cs386-software-engineering" -> "CS 386 Software Engineering"
  if (groupName.includes('cs386')) {
    variations.push('CS 386 Software Engineering');
    variations.push('CS386 Software Engineering');
    variations.push('CS 386 SoftwareEngineering');
    // Add the exact format found in the database
    variations.push('CS386 - Software Engineering');
    variations.push('CS386 - SoftwareEngineering');
  }
  
  // Remove duplicates while preserving order
  return [...new Set(variations)];
}

// Helper function to escape regex special characters
function escapeRegex(string) {
  return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

async function bypassTask(context, org, argument) {
  try {
    const { owner, repo } = context.repo();
    const user = context.payload.comment.user.login;
    
    // Double-check admin status for security
    if (!await isClassAdmin(context, org, user)) {
      return "Access denied. Only class admins can use bypass commands.";
    }
    
    let questId, taskId;
    
    // If no argument provided, use current quest and task
    if (!argument || argument.trim() === '') {
      // Connect to database to get current quest and task
      await connectToDatabase();
      
      // Get repository user (same logic as main comment handler)
      let dbUser = repo;
      if (repo.includes('-oss-doorway')) {
        dbUser = repo;
      } else if (repo.endsWith('-custom-oss-doorway')) {
        dbUser = repo.replace(/-custom-oss-doorway$/, '');
      }
      
      // Download user data
      let user_document;
      try {
        user_document = await db.downloadUserData(dbUser);
      } catch (error) {
        mongoose.disconnect();
        return `Error: User ${dbUser} not found in database. Please create user first with /new_user ${dbUser}`;
      }
      
      // Check if user has current quest and task
      if (!user_document.user_data.current || !user_document.user_data.current.quest || !user_document.user_data.current.task) {
        mongoose.disconnect();
        return "❌ No active quest or task found. Please start a quest first.";
      }
      
      questId = user_document.user_data.current.quest;
      taskId = user_document.user_data.current.task;
      
      mongoose.disconnect();
      console.log(`[BYPASS] Auto-detected current quest: ${questId}, task: ${taskId}`);
    } else {
      // Parse the quest-task argument (format: "Q1 T1" or "q1 t1" - case-insensitive)
      const questTaskMatch = argument.trim().match(/^(q\d+)\s+(t\d+)$/i);
      if (!questTaskMatch) {
        return "❌ Invalid bypass format. Use: `/bypass` (current task) or `/bypass Q1 T1` (specific task)";
      }
      
      questId = questTaskMatch[1].toUpperCase(); // e.g., "q1" -> "Q1"
      taskId = questTaskMatch[2].toUpperCase();  // e.g., "t1" -> "T1"
    }
    
    console.log(`[BYPASS] Admin ${user} initiated bypass for repo: ${repo}, quest: ${questId}, task: ${taskId}`);
    
    // Connect to database
    await connectToDatabase();
    
    // Get repository user (same logic as main comment handler)
    let dbUser = repo;
    if (repo.includes('-oss-doorway')) {
      dbUser = repo;
    } else if (repo.endsWith('-custom-oss-doorway')) {
      dbUser = repo.replace(/-custom-oss-doorway$/, '');
    }
    
    // Download user data
    let user_document;
    try {
      user_document = await db.downloadUserData(dbUser);
    } catch (error) {
      mongoose.disconnect();
      return `Error: User ${dbUser} not found in database. Please create user first with /new_user ${dbUser}`;
    }
    
    // Validate that the specified quest-task matches the current active one
    if (!user_document.user_data.current || 
        user_document.user_data.current.quest !== questId || 
        user_document.user_data.current.task !== taskId) {
      mongoose.disconnect();
      return `❌ Cannot bypass ${questId} ${taskId}. You are currently on quest ${user_document.user_data.current?.quest || 'none'} task ${user_document.user_data.current?.task || 'none'}. Only bypass the current active quest-task.`;
    }
    
    // Bypass the specific quest-task (combine quest and task without space for gamification module)
    const combinedTaskId = questId + taskId; // e.g., "Q1" + "T1" = "Q1T1"
    const response = await gameFunction.bypassSpecificTask(user_document.user_data, combinedTaskId, context, db);
    
    // Update user data
    await db.updateData(user_document);
    mongoose.disconnect();
    
    return response;
    
  } catch (error) {
    console.error(`[BYPASS] Error in bypassTask:`, error);
    try {
      mongoose.disconnect();
    } catch (disconnectError) {
      // Ignore disconnect errors
    }
    return `Error during bypass operation: ${error.message}`;
  }
}

async function checkOSSRepo() {
  if (!process.env.OSS_REPO) {
      // console.log('OSS_REPO is missing in the .env file.');
      // console.log('Expected input: <owner/repo>, owner is either a GitHub username or organization and repo is the OSS repo.')
      // console.warn('The bot cannot respond in this repo, it is read only. The user or organization should own the OSS repo.')
      // console.log('Please enter the repository:');
      
      const rl = readline.createInterface({
          input: process.stdin,
          output: process.stdout
      });

      return new Promise((resolve) => {
          rl.question('OSS_REPO: ', (answer) => {
              rl.close();
              
              fs.appendFileSync('.env', `OSS_REPO="${answer}"\n`);
              // console.log('OSS_REPO has been added to .env file.\n');
              resolve(answer);
          });
      });
  } else {
      // console.log('✅ OSS_REPO found:', process.env.OSS_REPO, '\n');
      return process.env.OSS_REPO;
  }
}
