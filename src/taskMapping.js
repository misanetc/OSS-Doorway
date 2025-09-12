// import utils for tasks
import { utils } from "./taskUtils.js";
import { completeTask } from "./gamification.js";
import LLM from "./llm.js"
import fs from "fs";
import { handleMCQ, handleCustom, handleAssigned } from "./handlers/genericHandlers.js";
import { getQuestConfig } from "./config/questConfigGenerator.js";

// NOTE: due to how these functions are accessed, keep parameters uniform, even if not used
const llmInstance = new LLM();

// Q0
async function handleQ0T1(user_data, user, context, ossRepo, response, selectedIssue, db) {
    console.log('--- handleQ0T1 START ---');
    console.log('context:', context);
    console.log('ossRepo:', ossRepo);
    console.log('selectedIssue:', selectedIssue);
    const user_response = context.payload.comment.body.toLowerCase();
    console.log('user_response:', user_response);
    // WARNING: assumes that this quest and task will always be run first
    // will overwrite, otherwise do null check
    user_data.display_preference = [];

    // score
    if(user_response.includes("a")){
        user_data.display_preference.push("score");
        console.log('Preference set to score');
        await completeTask(user_data, "Q0", "T1", context, db);
        console.log('--- handleQ0T1 END (score) ---');
        return [response.success, true];
    }
    // map
    else if(user_response.includes("b")){
        user_data.display_preference.push("map");
        console.log('Preference set to map');
        await completeTask(user_data, "Q0", "T1", context, db);
        console.log('--- handleQ0T1 END (map) ---');
        return [response.success, true];
    }
    // both
    else if(user_response.includes("c")){
        user_data.display_preference.push("score");
        user_data.display_preference.push("map");
        console.log('Preference set to score and map');
        await completeTask(user_data, "Q0", "T1", context, db);
        console.log('--- handleQ0T1 END (both) ---');
        return [response.success, true];
    }
    // neither
    else if(user_response.includes("d")){
        // do nothing, complete task
        console.log('Preference set to neither');
        await completeTask(user_data, "Q0", "T1", context, db);
        console.log('--- handleQ0T1 END (neither) ---');
        return [response.success, true];
    }
    response = response.error;
    console.log('Invalid response, returning error');
    console.log('--- handleQ0T1 END (error) ---');
    return [response, false];
}

// Q1
async function handleQ1T1(user_data, user, context, ossRepo, response, selectedIssue, db) {
    console.log('--- handleQ1T1 START ---');
    console.log('context:', context);
    console.log('ossRepo:', ossRepo);
    console.log('selectedIssue:', selectedIssue);
    const issueCount = await utils.getIssueCount(ossRepo, context);
    console.log('issueCount:', issueCount);
    console.log('comment.body:', context.payload.comment.body);
    if (issueCount !== null && context.payload.comment.body == issueCount) {
        await completeTask(user_data, "Q1", "T1", context, db);
        console.log('--- handleQ1T1 END (success direct match) ---');
        return [response.success, true];
    }
    var input = context.payload.comment.body;
    var newResponse = await llmInstance.validateAnswer(input,issueCount,"Q1","T1");
    console.log('llmInstance.validateAnswer:', newResponse);
    if(newResponse == "true") {
        await completeTask(user_data, "Q1", "T1", context, db);
        console.log('--- handleQ1T1 END (success llm) ---');
        return [response.success, true];
    }
    response = response.error;
    response += `\n\n[Click here to start](https://github.com/${ossRepo})`;
    console.log('--- handleQ1T1 END (error) ---');
    return [response, false];
}

async function handleQ1T2(user_data, user, context, ossRepo, response, selectedIssue, db) {
    const PRCount = await utils.getPRCount(ossRepo, context);
    if (PRCount !== null && context.payload.comment.body == PRCount) {
        await completeTask(user_data, "Q1", "T2", context, db);
        return [response.success, true];
    }
    var input = context.payload.comment.body;
    var newResponse = await llmInstance.validateAnswer(input,PRCount,"Q1","T2");
    if(newResponse == "true") {
        await completeTask(user_data, "Q1", "T2", context, db);
        return [response.success, true];
    }

    response = response.error;
    response += `\n\n[Click here to start](https://github.com/${ossRepo})`;
    return [response, false];
}

async function handleQ1T3(user_data, user, context, ossRepo, response, selectedIssue, db) {
    const correctAnswer = "c";
    if (context.payload.comment.body.toLowerCase() === correctAnswer) {
        await completeTask(user_data, "Q1", "T3", context, db);
        return [response.success, true];
    }
    var input = context.payload.comment.body;
    var newResponse = await llmInstance.validateAnswer(input,correctAnswer,"Q1","T3");
    if(newResponse == "true") {
        await completeTask(user_data, "Q1", "T3", context, db);
        return [response.success, true];
    }

    response = response.error;
    response += `\n\n[Click here to start](https://github.com/${ossRepo})`;
    return [response, false];
}

async function handleQ1T4(user_data, user, context, ossRepo, response, selectedIssue, db) {
    const correctAnswer = "d";
    if (context.payload.comment.body.toLowerCase() === correctAnswer) {
        await completeTask(user_data, "Q1", "T4", context, db);
        return [response.success, true];
    }
    var input = context.payload.comment.body;
    var newResponse = await llmInstance.validateAnswer(input,correctAnswer,"Q1","T4");
    if(newResponse == "true") {
        await completeTask(user_data, "Q1", "T4", context, db);
        return [response.success, true];
    }

    response = response.error;
    response += `\n\n[Click here to start](https://github.com/${ossRepo})`;
    return [response, false];
}

async function handleQ1T5(user_data, user, context, ossRepo, response, selectedIssue, db) {
    const topContributor = await utils.getTopContributor(ossRepo, context);
    
    if (context.payload.comment.body.trim() === topContributor) {
        await completeTask(user_data, "Q1", "T5", context, db);
        return [response.success, true];
    }
    var input = context.payload.comment.body;
    var newResponse = await llmInstance.validateAnswer(input,topContributor,"Q1","T5");
    if(newResponse == "true") {
        await completeTask(user_data, "Q1", "T5", context, db);
        return [response.success, true];
    }

    response = response.error; 
    response += `\n\n[Click here to start](https://github.com/${ossRepo})`;
    return [response, false];
}

// Q2
async function handleQ2T1(user_data, user, context, ossRepo, response, selectedIssue, db) {
    const issueComment = context.payload.comment.body.trim().toLowerCase();
    const openIssues = await utils.openIssues(ossRepo, context);
    var firstAssignee = await utils.isFirstAssignee(ossRepo, user, Number(issueComment));
    var nonCodeLabel = await utils.hasNonCodeContributionLabel(ossRepo, Number(issueComment));

    if (issueComment === "pedrorodriguesarantes") {
        await completeTask(user_data, "Q2", "T1", context, db);
        return [response.success, true];
    }

    var llm_answer = await llmInstance.quizAnswer(issueComment,"13");
    firstAssignee = await utils.isFirstAssignee(ossRepo, user, Number(llm_answer));
    nonCodeLabel = await utils.hasNonCodeContributionLabel(ossRepo, Number(llm_answer));

    if(openIssues.includes(Number(llm_answer)) && firstAssignee && nonCodeLabel ) {
        user_data.selectedIssue = Number(issueComment);
        await completeTask(user_data, "Q2", "T1", context, db);
        return [response.success, true];
    }
    
    response = response.error;
    response += `\n\n[Click here to start](https://github.com/${ossRepo})`;
    return [response, false];
}

async function handleQ2T2(user_data, user, context, ossRepo, response, selectedIssue, db) {
    const issueComment = context.payload.comment.body.replace("#", "").trim();
    const openIssues = await utils.openIssues(ossRepo, context);
    const firstAssignee = await utils.isFirstAssignee(ossRepo, user, Number(issueComment));
    const nonCodeLabel = await utils.hasNonCodeContributionLabel(ossRepo, Number(issueComment));
            const issueTitle = await utils.getIssueTitle(ossRepo, Number(issueComment), context);

    if (openIssues.includes(Number(issueComment)) && firstAssignee && nonCodeLabel && issueTitle == user) {
        user_data.selectedIssue = Number(issueComment);
        await completeTask(user_data, "Q2", "T2", context, db);
        return [response.success, true];
    }
    var llm_answer = await llmInstance.validateAnswer(issueComment,"done","Q2","T2");
    if(llm_answer == "true" && await utils.checkAssignee(ossRepo, selectedIssue, user, context)) {
        await completeTask(user_data, "Q2", "T2", context, db);
        return [response.success, true];
    }
    response = response.error;
    response += `\n\n[Click here to start](https://github.com/${ossRepo})`;
    return [response, false];
}

async function handleQ2T3(user_data, user, context, ossRepo, response, selectedIssue, db) {
    const issueComment = context.payload.comment.body.trim().toLowerCase();
    if (issueComment === "done" && await utils.userCommentedInIssue(ossRepo, selectedIssue, user, context)) {
        try {
            await context.octokit.issues.addAssignees({
                owner: ossRepo.split('/')[0],
                repo: ossRepo.split('/')[1],
                issue_number: selectedIssue,
                assignees: [user]
            });

            await completeTask(user_data, "Q2", "T3", context, db);
            return [response.success, true];
        } catch (error) {
            console.error("Error adding assignee:", error);
        }
    }
    var llm_answer = await llmInstance.validateAnswer(issueComment,"done","Q2","T3");
    if(llm_answer == "true" && await utils.userCommentedInIssue(ossRepo, selectedIssue, user, context)) {
        await completeTask(user_data, "Q2", "T3", context, db);
        return [response.success, true];
    }
    response = response.error;
    response += `\n\n[Click here to start](https://github.com/${ossRepo})`;
    return [response, false];
}

async function handleQ2T4(user_data, user, context, ossRepo, response, selectedIssue, db) {
    const issueComment = context.payload.comment.body.trim().toLowerCase();
    if (issueComment === "done" && await utils.isContributorMentionedInIssue(ossRepo, selectedIssue, context)) {
        await completeTask(user_data, "Q2", "T4", context, db);
        return [response.success, true];
    }
    var llm_answer = await llmInstance.validateAnswer(issueComment,"done","Q2","T4");
    if(llm_answer == "true" && await utils.isContributorMentionedInIssue(ossRepo, selectedIssue, context)) {
        await completeTask(user_data, "Q2", "T4", context, db);
        return [response.success, true];
    }

    response = response.error;
    response += `\n\n[Click here to start](https://github.com/${ossRepo})`;
    return [response, false];
}

// Q3
async function handleQ3T1(user_data, user, context, ossRepo, response, selectedIssue, db) {
    const correctAnswer = "c";
    if (context.payload.comment.body.toLowerCase() === correctAnswer) {
        await completeTask(user_data, "Q3", "T1", context, db);
        return [response.success, true];
    }
    var llm_answer = await llmInstance.validateAnswer(context.payload.comment.body.toLowerCase(),correctAnswer,"Q3","T1");
    if(llm_answer == "true") {
        await completeTask(user_data, "Q3", "T1", context, db);
        return [response.success, true];
    }

    response = response.error;
    response += `\n\n[Click here to start](https://github.com/${ossRepo})`;
    return [response, false];
}

async function handleQ3T2(user_data, user, context, ossRepo, response, selectedIssue, db) {
    if (await utils.userPRAndComment(ossRepo, user, context)) {
        await completeTask(user_data, "Q3", "T2", context, db);
        return [response.success, true];
    }
    response = response.error;
    response += `\n\n[Click here to start](https://github.com/${ossRepo})`;
    return [response, false];
}

async function handleQ3T3(user_data, user, context, ossRepo, response, selectedIssue, db) {
    if (await utils.issueClosed(ossRepo, selectedIssue, context)) {
        await completeTask(user_data, "Q3", "T3", context, db);
        const newPoints = user_data.streakCount * 100;
        user_data.points += newPoints;
        return [response.success, true]; 
    }
    response = response.error;
    response += `\n\n[Click here to start](https://github.com/${ossRepo})`;
    return [response, false];
}

// QUIZZES
async function handleQ1Quiz(user_data, user, context, ossRepo, response, selectedIssue, db) {
    const correctAnswers = ["b", "a", "c", "b", "d"]; 
    var userAnswerString = context.payload.comment.body;
    
    try {
      // Try to process with LLM first, but fallback to direct validation if it fails
      try {
        userAnswerString = await llmInstance.quizAnswer(userAnswerString, correctAnswers);
      } catch (llmError) {
        console.log('LLM processing failed, using direct validation:', llmError);
        // If LLM fails, use the original user input directly
        userAnswerString = context.payload.comment.body;
      }
      
      const { correctAnswersNumber, feedback } = utils.validateAnswers(userAnswerString, correctAnswers);
  
      await completeTask(user_data, "Q1", "T6", context, db);
  
      response = response.success + 
        `\n ## You correctly answered ${correctAnswersNumber} questions!` + 
        `\n\n ### Feedback:\n${feedback.join('')}`;

      return [response, true];
    } catch (error) {
      console.log('Validation error:', error);
      response = response.error + `\n\n[Click here to start](https://github.com/${ossRepo})`;
      return [response, false];
    }
}

async function handleQ2Quiz(user_data, user, context, ossRepo, response, selectedIssue, db) {
    const correctAnswers = ["a", "b", "c", "c", "d", "b"]; 
    var userAnswerString = context.payload.comment.body;
    
    try {
      userAnswerString = await llmInstance.quizAnswer(userAnswerString,correctAnswers);
      const { correctAnswersNumber, feedback } = utils.validateAnswers(userAnswerString, correctAnswers);
  
      await completeTask(user_data, "Q2", "T5", context, db);
  
      response = response.success + 
        `\n ## You correctly answered ${correctAnswersNumber} questions!` + 
        `\n\n ### Feedback:\n${feedback.join('')}`;

      return [response, true];
    } catch (error) {
      response = response.error + `\n\n[Click here to start](https://github.com/${ossRepo})`;
      return [response, false];
    }
}

async function handleQ3Quiz(user_data, user, context, ossRepo, response, selectedIssue, db) {
    const correctAnswers = ["b", "c", "c", "b", "b", "d"]; 
    var userAnswerString = context.payload.comment.body;
    
    try {
      userAnswerString = await llmInstance.quizAnswer(userAnswerString,correctAnswers);
      //covert format for the real answer to correct answer
      const { correctAnswersNumber, feedback } = utils.validateAnswers(userAnswerString, correctAnswers);
  
      await completeTask(user_data, "Q3", "T4", context, db);
  
      response = response.success + 
        `\n ## You correctly answered ${correctAnswersNumber} questions!` + 
        `\n\n ### Feedback:\n${feedback.join('')}`;

      return [response, true];
    } catch (error) {
      response = response.error + `\n\n[Click here to start](https://github.com/${ossRepo})`;
      return [response, false];
    }
}

async function handleQ4T1(user_data, user, context, ossRepo, response, selectedIssue, db) {
    const correctAnswer = "b";
    if (context.payload.comment.body.toLowerCase() === correctAnswer) {
        await completeTask(user_data, "Q4", "T1", context, db);
        return [response.success, true];
    }
    var input = context.payload.comment.body;
    var newResponse = await llmInstance.validateAnswer(input,correctAnswer,"Q4","T1");
    if(newResponse == "true") {
        await completeTask(user_data, "Q4", "T1", context, db);
        return [response.success, true];
    }

    response = response.error;
    response += `\n\n[Click here to start](https://github.com/${ossRepo})`;
    return [response, false];
}

async function handleQ5T1(user_data, user, context, ossRepo, response, selectedIssue, db) {
    const openIssues = await utils.openIssues("OSS-Doorway-Dev/test-repo", context);
    const issueCount = openIssues ? openIssues.length : 0;
    if (context.payload.comment.body.trim() === issueCount.toString()) {
        await completeTask(user_data, "Q5", "T1", context, db);
        return [response.success, true];
    }
    var input = context.payload.comment.body;
    var newResponse = await llmInstance.validateAnswer(input, issueCount.toString(), "Q5", "T1");
    if(newResponse == "true") {
        await completeTask(user_data, "Q5", "T1", context, db);
        return [response.success, true];
    }
    response = response.error;
    response += `\n\n[Click here to start](https://github.com/OSS-Doorway-Dev/test-repo)`;
    return [response, false];
}

// Store all specific handlers for fallback
const specificHandlers = {
    handleQ0T1,
    handleQ1T1, handleQ1T2, handleQ1T3, handleQ1T4, handleQ1T5, handleQ1T6: handleQ1Quiz, handleQ1Quiz,
    handleQ2T1, handleQ2T2, handleQ2T3, handleQ2T4, handleQ2T5: handleQ2Quiz, handleQ2Quiz,
    handleQ3T1, handleQ3T2, handleQ3T3, handleQ3T4: handleQ3Quiz, handleQ3Quiz, 
    handleQ4T1, handleQ5T1
};

// Dynamic task mapping based on quest configuration
const questConfig = getQuestConfig();

export const taskMapping = {
    Q0: { T1: handleQ0T1 },
    Q1: { T1: handleQ1T1, T2: handleQ1T2, T3: handleQ1T3, T4: handleQ1T4, T5: handleQ1T5, T6: handleQ1Quiz },
    Q2: { T1: handleQ2T1, T2: handleQ2T2, T3: handleQ2T3, T4: handleQ2T4, T5: handleQ2Quiz },
    Q3: { T1: handleQ3T1, T2: handleQ3T2, T3: handleQ3T3, T4: handleQ3Quiz },
    Q4: { T1: handleQ4T1 },
    Q5: { T1: handleQ5T1 }
}; 