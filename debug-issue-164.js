/**
 * Diagnostic script to check why issue #164 is not being accepted
 * and why the wrong repo is being used
 */

import dotenv from 'dotenv';
import { MongoClient } from 'mongodb';

dotenv.config();

const OSS_DOORWAY_DB_URI = process.env.OSS_DOORWAY_DB_URI || 'mongodb+srv://cna93:gamification@gamification.nwes9ze.mongodb.net/?retryWrites=true&w=majority&appName=gamification';
const OSS_DOORWAY_DB_NAME = process.env.OSS_DOORWAY_DB_NAME || 'test';
const CLASS_ID = '696ebe63b1aef30efd02e0f8-test-1768915941634';

async function debugIssue164() {
    let client;
    
    try {
        console.log('🔍 Connecting to database...');
        client = new MongoClient(OSS_DOORWAY_DB_URI);
        await client.connect();
        console.log('✅ Connected to database');
        
        const db = client.db(OSS_DOORWAY_DB_NAME);
        const questConfigsCollection = db.collection('questconfigs');
        
        // Find the config for this class
        console.log(`\n📋 Looking for config with classId/groupId/configId: ${CLASS_ID}`);
        const config = await questConfigsCollection.findOne({
            $or: [
                { classId: CLASS_ID },
                { groupId: CLASS_ID },
                { configId: CLASS_ID }
            ]
        });
        
        if (!config) {
            console.log('❌ Config not found!');
            return;
        }
        
        console.log('✅ Config found!');
        console.log(`\n📊 Config structure:`);
        console.log(`  - Has questSequence: ${!!config.questSequence}`);
        console.log(`  - Has config: ${!!config.config}`);
        console.log(`  - Has configData: ${!!config.configData}`);
        
        // Check questSequence format
        if (config.questSequence && Array.isArray(config.questSequence)) {
            console.log(`\n🔍 Quest Sequence (${config.questSequence.length} quests):`);
            config.questSequence.forEach((quest, idx) => {
                console.log(`\n  Quest ${idx + 1}:`);
                console.log(`    questId: ${quest.questId}`);
                console.log(`    title: ${quest.title}`);
                
                if (quest.tasks) {
                    console.log(`    Tasks (${Object.keys(quest.tasks).length}):`);
                    for (const [taskId, task] of Object.entries(quest.tasks)) {
                        if (taskId !== 'metadata') {
                            console.log(`      ${taskId}:`);
                            console.log(`        ossRepository: ${task.ossRepository || 'NOT SET'}`);
                            console.log(`        type: ${task.type || 'NOT SET'}`);
                            
                            // Check if this is Q3.T2 (after normalization, Q3 is the 3rd quest)
                            // Q1 = index 0, Q2 = index 1, Q3 = index 2
                            if (idx === 2 && taskId === 'T2') {
                                console.log(`        ⚠️  THIS IS Q3.T2!`);
                                console.log(`        ⚠️  ossRepository is: ${task.ossRepository || 'MISSING - will use student repo!'}`);
                            }
                        }
                    }
                }
            });
        }
        
        // Check legacy config format
        if (config.config) {
            console.log(`\n🔍 Legacy Config format:`);
            const questKeys = Object.keys(config.config).filter(k => k !== 'map_repo_link');
            console.log(`  Quest keys: ${questKeys.join(', ')}`);
            
            // Check Q3.T2 in legacy format
            if (config.config['Q3'] && config.config['Q3']['T2']) {
                console.log(`\n  Q3.T2 in legacy format:`);
                console.log(`    ossRepository: ${config.config['Q3']['T2'].ossRepository || 'NOT SET'}`);
            } else {
                console.log(`\n  ⚠️  Q3.T2 not found in legacy config`);
            }
        }
        
        // Check what the normalized quest IDs would be
        console.log(`\n🔍 Normalized Quest IDs (for test repos):`);
        if (config.questSequence) {
            config.questSequence.forEach((quest, idx) => {
                const normalizedId = `Q${idx + 1}`;
                console.log(`  ${quest.questId} → ${normalizedId}`);
                
                if (normalizedId === 'Q3' && quest.tasks && quest.tasks['T2']) {
                    console.log(`    ⚠️  After normalization, this becomes Q3.T2`);
                    console.log(`    ⚠️  ossRepository: ${quest.tasks['T2'].ossRepository || 'MISSING'}`);
                }
            });
        }
        
    } catch (error) {
        console.error('❌ Error:', error);
    } finally {
        if (client) {
            await client.close();
            console.log('\n🔌 Disconnected from database');
        }
    }
}

debugIssue164();
